#include "PaperFlight.h"
#include "PaperData.h"
#include "StreamPlan.h"
#include "HAL/PlatformTime.h"
#include "PaperWeather.h"
#include "Async/Async.h"
#include "Camera/CameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Containers/Queue.h"
#include "Engine/AssetManager.h"
#include "Engine/StreamableManager.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "HAL/PlatformMisc.h"
#include "InputCoreTypes.h"
#include "Materials/Material.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "Misc/PackageName.h"
#include "ProceduralMeshComponent.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl,PaperplaneTO,"PaperplaneTO");

namespace
{
using FDecoded=TSharedPtr<PTO::Tile,ESPMode::ThreadSafe>;
struct FReady
{
    FIntPoint Key;
    FDecoded Payload;
};
struct FWork
{
    PTO::Data Data;
    TQueue<FReady,EQueueMode::Mpsc> Done;
};
struct FResident
{
    FDecoded Payload;
    TArray<TWeakObjectPtr<UMeshComponent>> Components;
    void Unload()
    {
        for (const auto& Ref:Components) if (Ref.IsValid()) Ref->DestroyComponent();
    }
};

UProceduralMeshComponent* Upload(APaperFlightPawn* Owner,UMaterialInterface* Paint,const PTO::Mesh& Mesh,PTO::Vec Centre={})
{
    auto* Part=NewObject<UProceduralMeshComponent>(Owner);
    Part->SetupAttachment(Owner->GetRootComponent());
    Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Part->SetCanEverAffectNavigation(false);
    Part->SetRelativeLocation(PTO::Unreal(Centre));
    const int32 Size=int32(Mesh.verts.size());
    TArray<FVector> Points,Normals;
    TArray<FVector2D> UV,Features,Empty;
    TArray<FColor> Colors;
    TArray<FProcMeshTangent> Tangents;
    TArray<int32> Triangles;
    Points.Reserve(Size); Normals.Reserve(Size); UV.Reserve(Size); Features.Reserve(Size); Colors.Reserve(Size);
    Tangents.Reserve(Size);
    for (const auto& V:Mesh.verts)
    {
        Points.Add(PTO::Unreal(V.p-Centre));
        const FVector Normal=PTO::Unreal(V.normal).GetSafeNormal();
        Normals.Add(Normal);
        UV.Emplace(V.u,V.v); Features.Emplace(double(V.surface),V.seed);
        Colors.Add(PTO::Tint(V.tint).ToFColor(false));
        const FVector Tangent=(FMath::Abs(Normal.Z)>.99)?FVector::RightVector:FVector::CrossProduct(Normal,FVector::UpVector).GetSafeNormal();
        Tangents.Emplace(Tangent,true);
    }
    Triangles.Append(Mesh.index.data(),int32(Mesh.index.size()));
    Part->CreateMeshSection(0,Points,Triangles,Normals,UV,Features,Empty,Empty,Colors,Tangents,false);
    Part->SetMaterial(0,Paint);
    Part->RegisterComponent();
    return Part;
}
FIntPoint Cell(PTO::Vec Pos) { return FIntPoint(FMath::FloorToInt32(Pos.x*.001),FMath::FloorToInt32(Pos.y*.001)); }
double DistanceSquared(FIntPoint P,PTO::Vec V)
{
    const double DX=P.X*1000.+500.-V.x,DY=P.Y*1000.+500.-V.y;
    return DX*DX+DY*DY;
}
FRotator Heading(double Radians) { return FRotator(0.,Radians*360./PTO::Tau,0.); }
FString TimeString(double Sec)
{
    const int32 Total=FMath::FloorToInt32(Sec*100.);
    return FString::Printf(TEXT("%02d:%02d.%02d"),Total/6000,Total/100%60,Total%100);
}
}

struct FPaperScene
{
    TSharedPtr<FWork,ESPMode::ThreadSafe> Work=MakeShared<FWork,ESPMode::ThreadSafe>();
    TMap<FIntPoint,FResident> Active;
    TSet<FIntPoint> Pending;
    // GPU scene lifetime is independent of the small CPU collision ring.
    TMap<FIntPoint,TWeakObjectPtr<UStaticMeshComponent>> Rendered;
    TMap<FIntPoint,TSharedPtr<FStreamableHandle>> Loading;
    PTO::StreamPlan Plan;
    TArray<FIntPoint> Requests,Warm,Retire;
    int32 Cursor=0;
    bool bBaked=false,bPriming=true;
    float Reveal=0.f;
    int32 ReadyCount=0,RequiredCount=0;
    PTO::Flight Glider;
    PTO::Vec CameraPos;
    PTO::Weather Weather;
    double LastSkyUpdate=-1.;
    PTO::Conditions LastSky{0.,0.,0.};
    TArray<FVector> Drops;
    TArray<FColor> DropColors;
    int32 RainCount=0;
    int32 Gate=0,Area=0,Crashes=0;
    float Cooldown=0.f,Toast=0.f;
    double Best=0.;
    bool bFlying=false,bFree=false,bPaused=false,bWon=false,bInvalid=false,bCameraSet=false,bCovered=false,bSmoke=false;
    FString Message;
    const PTO::Data& City() const {return Work->Data;}
    const PTO::Course& Route() const {return City().Route;}
    PTO::Vec Target() const {return Route().gates[std::min(size_t(Gate),Route().gates.size()-1)];}
    bool Obstacle(PTO::Vec Point) const
    {
        if (Point.z<City().Dem.z(Point)+.9 || Route().landmarkHit(Point,City().Dem)) return true;
        const FIntPoint Origin=Cell(Point);
        // Adjacent tiles can own a footprint crossing the 1 km tile seam.
        for (int X=-1;X<=1;++X)
            for (int Y=-1;Y<=1;++Y)
                if (const auto* Entry=Active.Find(Origin+FIntPoint(X,Y)))
                    if (Entry->Payload->contains(Point)) return true;
        return false;
    }
    bool Inside(PTO::Vec Position) const
    {
        const FIntPoint Origin=Cell(Position);
        for (int X=-1;X<=1;++X)
            for (int Y=-1;Y<=1;++Y)
                if (City().Tiles.Contains(Origin+FIntPoint(X,Y))) return true;
        return false;
    }
    void Respawn()
    {
        Glider.pos=Gate?Route().gates[Gate-1]:(bFree?City().Spawns[Area]:Route().start);
        if (bFree)
        {
            Glider.yaw=Area==0?PTO::course(Glider.pos,Route().gates.front()):PTO::course(Glider.pos,{});
        }
        else Glider.yaw=PTO::course(Glider.pos,Target());
        Glider.pitch=0.; Glider.bank=0.; Glider.speed=42.; Glider.energy=1.; Glider.powered=false;
        bCameraSet=false;
    }
};

APaperFlightMode::APaperFlightMode()
{
    DefaultPawnClass=APaperFlightPawn::StaticClass();
    HUDClass=APaperFlightHUD::StaticClass();
}
void APaperFlightMode::RestartPlayer(AController* NewPlayer)
{
    if (NewPlayer) RestartPlayerAtTransform(NewPlayer,FTransform::Identity);
}
APaperFlightPawn::APaperFlightPawn()
{
    PrimaryActorTick.bCanEverTick=true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Origin")));
    Chase=CreateDefaultSubobject<UCameraComponent>(TEXT("Chase"));
    Chase->SetupAttachment(RootComponent);
    Chase->bUsePawnControlRotation=false;
    Chase->FieldOfView=79.f;
    auto& PP=Chase->PostProcessSettings;
    PP.bOverride_AutoExposureMinBrightness=true; PP.AutoExposureMinBrightness=1.f;
    PP.bOverride_AutoExposureMaxBrightness=true; PP.AutoExposureMaxBrightness=6.f;
    PP.bOverride_BloomIntensity=true; PP.BloomIntensity=.21f;
    PP.bOverride_VignetteIntensity=true; PP.VignetteIntensity=.15f;
    // Centimetres. A useful GI radius has to reach the ground during the
    // high-rise turns. The most expensive trace mode stays opt-in.
    const bool bPerformance=FParse::Param(FCommandLine::Get(),TEXT("PaperPerformance"));
    PP.bOverride_LumenSceneViewDistance=true; PP.LumenSceneViewDistance=bPerformance?35000.f:65000.f;
    PP.bOverride_LumenMaxTraceDistance=true; PP.LumenMaxTraceDistance=bPerformance?24000.f:46000.f;
    PP.bOverride_LumenSceneDetail=true; PP.LumenSceneDetail=bPerformance?1.f:1.35f;
    PP.bOverride_LumenSceneLightingQuality=true; PP.LumenSceneLightingQuality=bPerformance?1.f:1.25f;
    PP.bOverride_LumenFinalGatherQuality=true; PP.LumenFinalGatherQuality=bPerformance?1.f:1.25f;
    PP.bOverride_LumenReflectionQuality=true; PP.LumenReflectionQuality=bPerformance?1.f:1.4f;
    PP.bOverride_LumenMaxRoughnessToTraceReflections=true;
    PP.LumenMaxRoughnessToTraceReflections=bPerformance?.29f:.38f;
    PP.bOverride_LumenSceneLightingUpdateSpeed=true; PP.LumenSceneLightingUpdateSpeed=1.4f;
    PP.bOverride_LumenFinalGatherLightingUpdateSpeed=true; PP.LumenFinalGatherLightingUpdateSpeed=1.35f;
    PP.bOverride_LumenRayLightingMode=true;
    PP.LumenRayLightingMode=bPerformance?ELumenRayLightingModeOverride::SurfaceCache:
        ELumenRayLightingModeOverride::HitLightingForReflections;
}
void APaperFlightPawn::BeginPlay()
{
    Super::BeginPlay();
    Scene=MakeShared<FPaperScene>();
    auto& S=*Scene;
    S.bSmoke=FParse::Param(FCommandLine::Get(),TEXT("PaperSmoke"));
    if (!S.Work->Data.Init())
    {
        S.bInvalid=true;
        UE_LOG(LogTemp,Error,TEXT("Paperplane TO archive, terrain or course failed to load"));
        return;
    }
    FString SavedTime;
    if (FFileHelper::LoadFileToString(SavedTime,*(FPaths::ProjectSavedDir()/TEXT("PaperTime.txt")))) S.Best=FCString::Atod(*SavedTime);
    if (FPackageName::DoesPackageExist(TEXT("/Game/TOBaked/M_PaperToronto")))
        Paint=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/TOBaked/M_PaperToronto.M_PaperToronto"));
    if (Paint) Paint=UMaterialInstanceDynamic::Create(Paint,this);
    if (!Paint)
    {
        if (S.bSmoke) { S.bInvalid=true; return; }
        UE_LOG(LogTemp,Warning,TEXT("Run Build-Windows.ps1 to bake the Toronto materials and Nanite geometry."));
        Paint=UMaterial::GetDefaultMaterial(MD_Surface);
    }
    S.bBaked=FPackageName::DoesPackageExist(FString(TEXT("/Game/TOBaked/"))+PTO::BakedKey(0,0));
    UE_LOG(LogTemp,Display,TEXT("Paperplane city mode %s, map cells %d"),
        S.bBaked?TEXT("Nanite assets"):TEXT("procedural"),S.City().Tiles.Num());
    if (FParse::Param(FCommandLine::Get(),TEXT("PaperRequireBake")) && !S.bBaked)
    {
        S.bInvalid=true;
        UE_LOG(LogTemp,Error,TEXT("The packaged city has no baked geometry."));
        return;
    }
    const bool bPerformance=FParse::Param(FCommandLine::Get(),TEXT("PaperPerformance"));
    UMaterialInterface* RainPaint=nullptr;
    if (FPackageName::DoesPackageExist(TEXT("/Game/TOBaked/M_PaperRain")))
        RainPaint=LoadObject<UMaterialInterface>(nullptr,TEXT("/Game/TOBaked/M_PaperRain.M_PaperRain"));
    if (RainPaint)
    {
        S.RainCount=bPerformance?768:1792;
        Rain=NewObject<UProceduralMeshComponent>(this);
        Rain->SetupAttachment(RootComponent);
        Rain->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Rain->SetCanEverAffectNavigation(false);
        Rain->SetCastShadow(false);
        Rain->SetVisibleInRayTracing(false);
        Rain->SetMaterial(0,RainPaint);
        Rain->SetVisibility(false);
        Rain->RegisterComponent();
    }
    else
    {
        UE_LOG(LogTemp,Warning,TEXT("Rain material unavailable. Rebake the Toronto assets."));
        if (S.bSmoke) { S.bInvalid=true; return; }
    }
    if (S.bSmoke) S.Weather.mode=PTO::WeatherMode::Storm;
    Sun=NewObject<UDirectionalLightComponent>(this);
    Sun->SetupAttachment(RootComponent); Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetRelativeRotation(FRotator(-24.,51.,0.));
    Sun->SetIntensity(34.f); Sun->SetLightColor(FLinearColor(1.f,.895f,.765f));
    Sun->SetAtmosphereSunLight(true); Sun->RegisterComponent();
    Air=NewObject<USkyAtmosphereComponent>(this);
    Air->SetupAttachment(RootComponent); Air->RegisterComponent();
    Haze=NewObject<UExponentialHeightFogComponent>(this);
    Haze->SetupAttachment(RootComponent); Haze->SetFogDensity(.013f); Haze->SetStartDistance(14000.f);
    Haze->SetFogHeightFalloff(.025f);
    Haze->SetVolumetricFog(!bPerformance);
    Haze->SetVolumetricFogDistance(22000.f);
    Haze->SetVolumetricFogScatteringDistribution(.32f);
    Haze->RegisterComponent();
    Sky=NewObject<USkyLightComponent>(this);
    Sky->SetupAttachment(RootComponent); Sky->SetMobility(EComponentMobility::Movable);
    Sky->SetRealTimeCapture(true); Sky->SetIntensity(1.12f); Sky->RegisterComponent();

    PTO::Mesh Lake;
    Lake.panel({-60000,-60000,-.4},{60000,-60000,-.4},{60000,60000,-.4},{-60000,60000,-.4},
        0x144760,PTO::Lake,120000.,120000.);
    // Use the same metre grid as the water polygons inside streamed cells.
    for (auto& V:Lake.verts) { V.u=V.p.x; V.v=V.p.y; }
    Upload(this,Paint,Lake)->SetCastShadow(false);
    const auto Backdrop=PTO::horizon(S.City().Dem);
    if (!Backdrop.index.empty()) Upload(this,Paint,Backdrop)->SetCastShadow(false);
    PTO::Mesh Landmarks;
    TArray<uint8> Survey;
    if (!PTO::ReadPayload(Survey,TEXT("Landmarks.bin")) ||
        !PTO::surveyed(PTO::Bytes(Survey),Landmarks,&S.Work->Data.Route))
    {
        if (S.bSmoke) { S.bInvalid=true; return; }
        Landmarks=PTO::landmarks(S.Route(),S.City().Dem);
    }
    Upload(this,Paint,Landmarks);
    Hoop=Upload(this,Paint,PTO::hoop(S.Route().radius));
    Hoop->SetCastShadow(false);
    Plane=Upload(this,Paint,PTO::airplane());
    ResetFlight(false,0);
    S.bFlying=S.bSmoke;
    Stream();
    FrameCamera(0.);
}

void APaperFlightPawn::ResetFlight(bool bFree,int32 Area)
{
    auto& S=*Scene;
    S.bFree=bFree; S.Area=Area; S.Gate=0; S.Crashes=0;
    S.Glider={}; S.bWon=false; S.bPaused=false; S.bFlying=true;
    S.Cooldown=0.f; S.Toast=0.f; S.bCovered=false; S.Plan.valid=false; S.bPriming=true; S.Reveal=0.f;
    S.Respawn();
}
void APaperFlightPawn::Stream()
{
    auto& S=*Scene;
    const auto V=S.Glider.pos;
    const auto Origin=Cell(V);
    using Limits=PTO::Range;
    const auto RadiusSq=[](double M){return M*M;};
    // Keep the terrain and buildings together as one atomic rendering cell.
    // Handles hold strong references up to registration by the game thread.
    if (S.bBaked)
    {
        const double Deadline=FPlatformTime::Seconds()+(S.bPriming?.003:.0015);
        if (S.Plan.update(S.Glider))
        {
            const auto Ahead=V+S.Plan.offset;
            S.Requests.Reset(); S.Warm.Reset(); S.Retire.Reset(); S.Cursor=0;
            for (auto It=S.Loading.CreateIterator();It;++It)
            {
                if (DistanceSquared(It.Key(),V)<=RadiusSq(Limits::keep)) continue;
                It.Value()->CancelHandle();
                It.RemoveCurrent();
            }
            for (const auto& Entry:S.Rendered)
                if (DistanceSquared(Entry.Key,V)>RadiusSq(Limits::keep)) S.Retire.Add(Entry.Key);

            for (int X=-Limits::cells;X<=Limits::cells;++X)
                for (int Y=-Limits::cells;Y<=Limits::cells;++Y)
                {
                    const FIntPoint K=Origin+FIntPoint(X,Y);
                    if (!S.City().Tiles.Contains(K)) continue;
                    const double D=DistanceSquared(K,V);
                    if (D<RadiusSq(Limits::warm)) S.Warm.Add(K);
                    if (S.Rendered.Contains(K) || S.Loading.Contains(K)) continue;
                    if (Limits::wants(D,DistanceSquared(K,Ahead))) S.Requests.Add(K);
                }
            const auto Priority=[&](FIntPoint K)
            {
                return S.Plan.score(DistanceSquared(K,V),DistanceSquared(K,Ahead));
            };
            S.Requests.Sort([&](FIntPoint A,FIntPoint B){return Priority(A)<Priority(B);});
        }

        // Keep the next block in the flight path ahead of distant completions.
        // Process at least one when available, even on an unusually slow frame.
        int32 Budget=S.bPriming?3:2;
        do
        {
            FIntPoint Key(0,0);
            double Best=RadiusSq(Limits::keep+1.);
            bool bFound=false;
            for (const auto& Entry:S.Loading)
            {
                if (!Entry.Value->HasLoadCompleted()) continue;
                const double D=DistanceSquared(Entry.Key,V);
                if (!bFound || D<Best) { Key=Entry.Key; Best=D; bFound=true; }
            }
            if (!bFound) break;
            auto Handle=S.Loading.FindChecked(Key);
            S.Loading.Remove(Key);
            if (Best>RadiusSq(Limits::keep)) continue;
            auto* Mesh=Handle->GetLoadedAsset<UStaticMesh>();
            if (!Mesh)
            {
                UE_LOG(LogTemp,Error,TEXT("Missing baked cell %s"),*PTO::BakedKey(Key.X,Key.Y));
                S.bInvalid=true; return;
            }
            auto* Component=NewObject<UStaticMeshComponent>(this);
            Component->SetupAttachment(RootComponent);
            Component->SetRelativeLocation(PTO::Unreal({Key.X*1000.,Key.Y*1000.,0}));
            Component->SetStaticMesh(Mesh);
            Component->SetMaterial(0,Paint);
            Component->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            Component->SetCanEverAffectNavigation(false);
            Component->RegisterComponent();
            S.Rendered.Add(Key,TWeakObjectPtr<UStaticMeshComponent>(Component));
        } while (--Budget>0 && FPlatformTime::Seconds()<Deadline);

        // Spread disposal after a warp across frames. A return trip rebuilds
        // the retirement list, and the current position has final say.
        for (int32 I=0;I<4 && S.Retire.Num()>0;++I)
        {
            if (I>0 && FPlatformTime::Seconds()>=Deadline) break;
            const auto Key=S.Retire.Pop(EAllowShrinking::No);
            if (DistanceSquared(Key,V)<=RadiusSq(Limits::keep)) continue;
            auto Component=S.Rendered.FindChecked(Key);
            if (Component.IsValid()) Component->DestroyComponent();
            S.Rendered.Remove(Key);
        }
        if (S.bPriming)
        {
            S.RequiredCount=S.Warm.Num(); S.ReadyCount=0;
            for (FIntPoint Key:S.Warm) if (S.Rendered.Contains(Key)) ++S.ReadyCount;
            if (S.RequiredCount==S.ReadyCount) S.bPriming=false;
        }
        while (S.Cursor<S.Requests.Num() && S.Loading.Num()<8)
        {
            const FIntPoint Key=S.Requests[S.Cursor++];
            const auto Path=FSoftObjectPath(PTO::AssetPath(PTO::BakedKey(Key.X,Key.Y)));
            auto Handle=UAssetManager::GetStreamableManager().RequestAsyncLoad(Path,FStreamableDelegate());
            if (!Handle.IsValid()) { S.bInvalid=true; return; }
            S.Loading.Add(Key,MoveTemp(Handle));
        }
    }
    else S.bPriming=false;

    FReady Result;
    const double Keep=S.bBaked?Limits::physicsKeep:5600.;
    if (S.Work->Done.Dequeue(Result))
    {
        S.Pending.Remove(Result.Key);
        if (!Result.Payload.IsValid()) {S.bInvalid=true;return;}
        if (DistanceSquared(Result.Key,V)<RadiusSq(Keep))
        {
            auto& Resident=S.Active.Add(Result.Key);
            Resident.Payload=Result.Payload;
            auto& Tile=*Result.Payload;
            const PTO::Vec Location{Result.Key.X*1000.,Result.Key.Y*1000.,0};
            if (!Tile.terrain.index.empty()) Resident.Components.Emplace(Upload(this,Paint,Tile.terrain,Location));
            if (!Tile.buildings.index.empty()) Resident.Components.Emplace(Upload(this,Paint,Tile.buildings,Location));
            Tile.terrain=PTO::Mesh{}; Tile.buildings=PTO::Mesh{};
        }
    }
    for (auto It=S.Active.CreateIterator();It;++It)
        if (DistanceSquared(It.Key(),V)>RadiusSq(Keep)) { It.Value().Unload(); It.RemoveCurrent(); }

    S.bCovered=!S.bPriming;
    TArray<FIntPoint,TInlineAllocator<96>> Candidates;
    for (int X=-5;X<=5;++X) for (int Y=-5;Y<=5;++Y)
    {
        const FIntPoint K=Origin+FIntPoint(X,Y);
        if (!S.City().Tiles.Contains(K)) continue;
        const double D=DistanceSquared(K,V);
        if (D<RadiusSq(Limits::physicsWarm) && (!S.Active.Contains(K) || (S.bBaked && !S.Rendered.Contains(K))))
            S.bCovered=false;
        if (!S.Active.Contains(K) && !S.Pending.Contains(K) && D<RadiusSq(S.bBaked?Limits::physicsLoad:4800.))
            Candidates.Add(K);
    }
    Candidates.Sort([&](FIntPoint A,FIntPoint B){return DistanceSquared(A,V)<DistanceSquared(B,V);});
    for (FIntPoint Key:Candidates)
    {
        if (S.Pending.Num()>=3) break;
        S.Pending.Add(Key);
        const auto Work=S.Work;
        const bool bMakeBlocks=!S.bBaked;
        const PTO::Record Record=S.City().Tiles.FindChecked(Key);
        Async(EAsyncExecution::ThreadPool,[Work,Key,bMakeBlocks,Record]()
        {
            auto Payload=MakeShared<PTO::Tile,ESPMode::ThreadSafe>();
            FReady Ready{Key,FDecoded()};
            if (Work->Data.Decode(Record,*Payload,bMakeBlocks)) Ready.Payload=Payload;
            Work->Done.Enqueue(MoveTemp(Ready));
        });
    }
}
void APaperFlightPawn::UpdateWeather(double Dt)
{
    auto& S=*Scene;
    auto& Weather=S.Weather;
    Weather.tick(Dt,S.bFlying && !S.bWon);
    const auto& Conditions=Weather.air;
    if (auto* MID=Cast<UMaterialInstanceDynamic>(Paint.Get()))
    {
        static const FName Clock(TEXT("WeatherSeconds")),Parameters(TEXT("WeatherFX"));
        MID->SetScalarParameterValue(Clock,float(Weather.elapsed));
        MID->SetVectorParameterValue(Parameters,FLinearColor(float(Conditions.rain),float(Weather.wet),float(Weather.gust())));
    }
    // Decouple expensive scene invalidations from the water and leaf animation.
    if (Weather.elapsed-S.LastSkyUpdate<.1) return;
    if (S.LastSkyUpdate>=0. && std::abs(Conditions.mist-S.LastSky.mist)<.002 &&
        std::abs(Conditions.rain-S.LastSky.rain)<.002) return;
    S.LastSkyUpdate=Weather.elapsed;
    S.LastSky=Conditions;
    const float Mist=float(Conditions.mist),Cloud=FMath::Min(1.f,.53f*Mist+.74f*float(Conditions.rain));
    Sun->SetIntensity(34.f-26.f*Cloud);
    Sun->SetLightColor(FLinearColor(1.f-.19f*Cloud,.895f,.765f+.235f*Cloud));
    Air->SetMieScatteringScale(.003996f+.039f*Cloud);
    Sky->SetIntensity(1.12f+.39f*Cloud);
    Haze->SetFogDensity(.013f+.048f*Mist+.015f*Cloud);
    Haze->SetFogHeightFalloff(.025f+.011f*Mist);
    Haze->SetStartDistance(14000.f-12800.f*FMath::Max(Mist,Cloud));
    Haze->SetVolumetricFogExtinctionScale(.36f+1.4f*Mist);
}
void APaperFlightPawn::UpdateRain()
{
    auto& S=*Scene;
    if (!Rain || S.bPaused) return;
    if (!S.bCovered || S.Weather.air.rain<.01)
    {
        if (Rain->IsVisible()) Rain->SetVisibility(false);
        return;
    }
    const bool bFirst=S.Drops.IsEmpty();
    if (bFirst)
    {
        S.Drops.SetNumUninitialized(S.RainCount*3);
        S.DropColors.SetNumUninitialized(S.RainCount*3);
    }
    const auto& F=S.Glider;
    const auto Velocity=S.bFlying && !S.bWon && S.Cooldown<=0.f?F.nose()*F.speed:PTO::Vec{};
    for (int32 I=0;I<S.RainCount;++I)
    {
        const auto Drop=PTO::raindrop(uint32(I),S.CameraPos,Velocity,S.Weather);
        const int32 J=3*I;
        S.Drops[J]=PTO::Unreal(Drop.head-Drop.side);
        S.Drops[J+1]=PTO::Unreal(Drop.head+Drop.side);
        S.Drops[J+2]=PTO::Unreal(Drop.tail);
        S.DropColors[J]=S.DropColors[J+1]=FColor(180,213,240,uint8(255.*Drop.opacity));
        S.DropColors[J+2]=FColor(180,213,240,0);
    }
    Rain->SetWorldLocation(PTO::Unreal(S.CameraPos));
    if (bFirst)
    {
        TArray<int32> Indices;
        Indices.Reserve(S.Drops.Num());
        for (int32 I=0;I<S.Drops.Num();++I) Indices.Add(I);
        Rain->CreateMeshSection(0,S.Drops,Indices,{},{},S.DropColors,{},false);
    }
    else Rain->UpdateMeshSection(0,S.Drops,{},{},S.DropColors,{});
    if (!Rain->IsVisible()) Rain->SetVisibility(true);
}

void APaperFlightPawn::FrameCamera(double Dt)
{
    auto& S=*Scene;
    const auto& F=S.Glider;
    const auto Nose=F.nose();
    const FVector P=PTO::Unreal(F.pos);
    Plane->SetWorldLocationAndRotation(P,FRotator(F.pitch*360./PTO::Tau,F.yaw*360./PTO::Tau,F.bank*360./PTO::Tau));
    const PTO::Vec Offset{-std::sin(F.yaw)*8.,-std::cos(F.yaw)*8.,2.45-Nose.z*5.};
    const double Blend=1.-std::exp(-Dt*17.);
    const auto Ideal=F.pos+Offset;
    const auto Desired=S.bCameraSet?S.CameraPos+(Ideal-S.CameraPos)*Blend:Ideal;
    // Constrain after smoothing too. Testing the ideal view alone still lets
    // the camera interpolate through a wall while banking around a corner.
    S.CameraPos=PTO::safeCamera(F.pos,Desired,[&S](PTO::Vec Q){return S.Obstacle(Q);});
    const double Gap=(S.CameraPos-F.pos).len();
    Plane->SetVisibility(Gap>2.1);
    S.bCameraSet=true;
    const FVector View=PTO::Unreal(S.CameraPos);
    FRotator Facing=(P+PTO::Unreal(Nose)*14.+FVector(0,0,180)-View).Rotation();
    Facing.Roll=F.bank*8.;
    Chase->SetWorldLocationAndRotation(View,Facing);
    Chase->SetFieldOfView(float(76.+F.speed*.125));
    UpdateRain();
    Hoop->SetVisibility(!S.bFree && !S.bWon);
    if (!S.bFree && !S.bWon)
    {
        const auto Prev=S.Gate?S.Route().gates[S.Gate-1]:S.Route().start;
        Hoop->SetWorldLocationAndRotation(PTO::Unreal(S.Target()),Heading(PTO::course(Prev,S.Target())));
    }
}

void APaperFlightPawn::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    auto* PC=Cast<APlayerController>(GetController());
    if (!Scene || !PC) return;
    auto& S=*Scene;
    auto Press=[PC](const FKey& K){return PC->WasInputKeyJustPressed(K);};
    auto Held=[PC](const FKey& K){return PC->IsInputKeyDown(K);};
    if (!GIsEditor && Press(EKeys::Escape)) { FPlatformMisc::RequestExit(false,TEXT("PaperplaneTO")); return; }
    if (S.bInvalid) return;
    if (Press(EKeys::P) || Press(EKeys::Gamepad_Special_Right)) S.bPaused=!S.bPaused;
    if (Press(EKeys::Y) || Press(EKeys::Gamepad_DPad_Right)) S.Weather.next();
    if (Press(EKeys::R) || Press(EKeys::Gamepad_FaceButton_Left)) ResetFlight(S.bFree,S.Area);
    if (Press(EKeys::F) || Press(EKeys::Gamepad_FaceButton_Top)) ResetFlight(!S.bFree,0);
    const FKey Places[]={EKeys::One,EKeys::Two,EKeys::Three,EKeys::Four,EKeys::Five,EKeys::Six,EKeys::Seven,EKeys::Eight,EKeys::Nine};
    for (int I=0;I<FMath::Min(9,S.City().Spawns.Num());++I) if (Press(Places[I])) ResetFlight(true,I);
    if (Press(EKeys::Enter)||Press(EKeys::SpaceBar)||Press(EKeys::W)||Press(EKeys::Gamepad_FaceButton_Bottom))
    {
        if (S.bWon) ResetFlight(false,0);
        S.bFlying=true;
    }
    Stream();
    if (!S.bPaused && S.bCovered) UpdateWeather(FMath::Min(.1,double(DeltaSeconds)));
    if (!S.bCovered) S.Reveal=0.f;
    else S.Reveal=FMath::Min(1.f,S.Reveal+DeltaSeconds*3.5f);
    if (!S.bCovered || !S.bFlying || S.bPaused || S.bWon || S.bInvalid) {FrameCamera(0.); return;}
    const double Dt=FMath::Min(.1,double(DeltaSeconds));
    if (S.Cooldown>0.f)
    {
        S.Cooldown-=float(Dt);
        if (S.Cooldown<=0.f) {S.Respawn();S.Plan.valid=false; S.bPriming=true;S.bCovered=false;S.Reveal=0.f;FrameCamera(0.);}
        else UpdateRain();
        return;
    }
    S.Toast-=float(Dt);
    auto Axis=[PC](const FKey& Key)
    {
        const double V=PC->GetInputAnalogKeyState(Key);
        return FMath::Abs(V)<.12?0.:V;
    };
    const double Turn=int(Held(EKeys::D)||Held(EKeys::Right))-int(Held(EKeys::A)||Held(EKeys::Left))+Axis(EKeys::Gamepad_LeftX);
    const double Lift=int(Held(EKeys::W)||Held(EKeys::Up))-int(Held(EKeys::S)||Held(EKeys::Down))+Axis(EKeys::Gamepad_LeftY);
    const bool bBoost=Held(EKeys::SpaceBar)||Held(EKeys::Gamepad_FaceButton_Bottom)||Axis(EKeys::Gamepad_RightTriggerAxis)>.45;
    const int N=FMath::Max(1,FMath::CeilToInt32(Dt*120.));
    auto& F=S.Glider;
    for (int I=0;I<N;++I)
    {
        const PTO::Vec Prev=F.pos;
        F.step(Dt/N,Turn,Lift,bBoost);
        const bool bOutside=!S.Inside(F.pos);
        if (bOutside || PTO::intersectsPlane(F,[&S](PTO::Vec Q){return S.Obstacle(Q);}))
        {
            F.pos=Prev; ++S.Crashes; F.elapsed+=3.;
            S.Cooldown=1.2f; S.Message=bOutside?TEXT("MAP EDGE"):TEXT("HARD LANDING");
            break;
        }
        if (S.bFree || PTO::nearest(Prev,F.pos,S.Target())>S.Route().radius) continue;
        ++S.Gate; S.Toast=1.45f; F.energy=1.;
        if (S.Gate==int32(S.Route().gates.size()))
        {
            S.bWon=true;
            if (S.Best<=0. || S.Best>F.elapsed)
            {
                S.Best=F.elapsed;
                FFileHelper::SaveStringToFile(FString::SanitizeFloat(S.Best),*(FPaths::ProjectSavedDir()/TEXT("PaperTime.txt")));
            }
            break;
        }
    }
    FrameCamera(Dt);
    if (S.bSmoke && !S.Drops.IsEmpty() && F.elapsed>2. && S.Active.Num()>=2 && S.Crashes==0 && (F.pos-S.Route().start).len()>55.)
    {
        FString RunID;
        FParse::Value(FCommandLine::Get(),TEXT("PaperSmokeId="),RunID);
        const FString Proof=FString::Printf(TEXT("PTO_SMOKE_OK %s %d tiles, %d gates, %.2fm travelled"),*RunID,S.Active.Num(),
            int32(S.Route().gates.size()),(F.pos-S.Route().start).len());
        FFileHelper::SaveStringToFile(Proof,*(FPaths::ProjectSavedDir()/TEXT("PaperSmoke.ok")));
        UE_LOG(LogTemp,Display,TEXT("%s"),*Proof);
        FPlatformMisc::RequestExit(false,TEXT("PaperplaneTO"));
    }
}
void APaperFlightHUD::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas || !PlayerOwner || !GEngine) return;
    const auto* Pawn=Cast<APaperFlightPawn>(PlayerOwner->GetPawn());
    if (!Pawn || !Pawn->Scene) return;
    const auto& S=*Pawn->Scene;
    const float W=float(Canvas->SizeX),H=float(Canvas->SizeY);
    const float U=FMath::Max(.5f,FMath::Min(W/1440.f,H/850.f)),X=W*.035f;
    const FLinearColor White(.99f,.98f,.94f),Gold(1.f,.52f,.16f),Mint(.27f,.89f,.78f),Ink(.005f,.016f,.03f,.82f);
    auto Write=[&](const FString& Text,float PX,float PY,float Scale,FLinearColor Color,bool bCenter=false)
    {
        float TW=0,TH=0;
        GetTextSize(Text,TW,TH,GEngine->GetMediumFont(),U*Scale);
        DrawText(Text,Color,PX-(bCenter?.5f*TW:0),PY,GEngine->GetMediumFont(),U*Scale,false);
    };
    if (S.bInvalid)
    {
        Write(TEXT("Toronto data failed to load. Check the project log."),W*.5f,H*.48f,1.4f,White,true);return;
    }
    if (S.Reveal<1.f) DrawRect(FLinearColor(.006f,.018f,.028f,1.f-S.Reveal),0,0,W,H);
    const auto& F=S.Glider;
    const auto Count=int32(S.Route().gates.size());
    DrawRect(Ink,X,32*U,306*U,90*U);
    DrawRect(Gold,X,32*U,4*U,90*U);
    Write(TEXT("P A P E R P L A N E    /    T O"),X+19*U,47*U,1.07f,Mint);
    Write(S.bFree?S.City().Areas[S.Area]:FString::Printf(TEXT("GATE    %02d / %02d"),FMath::Min(S.Gate+1,Count),Count),X+19*U,73*U,1.55f,White);
    const float Right=W-X-260*U;
    DrawRect(Ink,Right,32*U,260*U,90*U);
    Write(S.bFree?TEXT("FREE FLIGHT"):TimeString(F.elapsed),Right+18*U,44*U,1.74f,White);
    Write(FString::Printf(TEXT("BEST    %s"),S.Best>0?*TimeString(S.Best):TEXT("--:--.--")),Right+18*U,84*U,1.f,Gold);
    if (S.bFlying && !S.bWon && !S.bPaused && S.bCovered && !S.bFree && S.Cooldown<=0.f)
    {
        const double Delta=std::remainder(PTO::course(F.pos,S.Target())-F.yaw,PTO::Tau);
        const float Offset=float(PTO::clamp(Delta,-1.,1.)*200.);
        const FString Cue=FString::Printf(TEXT("%s  %dm  %s"),
            Delta<-.3?TEXT("<"):TEXT(""),int((F.pos-S.Target()).len()),Delta>.3?TEXT(">"):TEXT(""));
        DrawRect(Ink,W*.5f+(Offset-66)*U,44*U,132*U,39*U);
        Write(Cue,W*.5f+Offset*U,53*U,1.12f,Gold,true);
        const double DZ=S.Target().z-F.pos.z;
        if (FMath::Abs(DZ)>20.)
            Write(FString::Printf(TEXT("%s  %dm"),DZ>0.?TEXT("CLIMB"):TEXT("DIVE"),int(FMath::Abs(DZ))),
                W*.5f+Offset*U,90*U,.91f,White,true);
        if (S.Toast>0.f) Write(TEXT("GATE CLEARED   +   BOOST"),W*.5f,H*.21f,1.35f,White,true);
    }
    DrawRect(Ink,X,H-123*U,365*U,83*U);
    Write(FString::Printf(TEXT("%3d km/h      %3d m AGL"),int(F.speed*3.6),int(std::max(0.,F.pos.z-S.City().Dem.z(F.pos)))),X+17*U,H-110*U,1.43f,White);
    DrawRect(FLinearColor(.22f,.29f,.3f),X+17*U,H-67*U,330*U,7*U);
    DrawRect(F.powered?Gold:Mint,X+17*U,H-67*U,330*U*float(F.energy),7*U);
    const TCHAR* Presets[]={TEXT("AUTO"),TEXT("CLEAR"),TEXT("MIST"),TEXT("RAIN"),TEXT("STORM")};
    Write(FString::Printf(TEXT("Y   Weather     /     %s"),Presets[int32(S.Weather.mode)]),W-X-440*U,H-108*U,1.f,Mint);
    Write(TEXT("R   Restart      F   Mode      P   Pause      Esc   Quit"),W-X-440*U,H-78*U,1.f,White);
    if (!S.bFlying || S.bPaused || S.bWon || !S.bCovered || S.Cooldown>0.f)
    {
        const bool bWait=!S.bCovered;
        const FString Title=bWait?TEXT("LOADING TORONTO"):S.bWon?TEXT("CIRCUIT COMPLETE"):S.bPaused?TEXT("ON HOLD"):
            S.Cooldown>0.f?S.Message:FString(TEXT("FLY TORONTO"));
        DrawRect(Ink,W*.5f-407*U,H*.26f,814*U,181*U);
        Write(Title,W*.5f,H*.26f+17*U,2.45f,White,true);
        const FString Sub=bWait?FString::Printf(TEXT("Preparing local map  %d / %d"),S.bBaked?S.ReadyCount:S.Active.Num(),
            S.bBaked?S.RequiredCount:S.Active.Num()+S.Pending.Num()):S.bWon?TimeString(F.elapsed)+TEXT("    /    ENTER TO REPLAY"):
            S.bPaused?TEXT("P   RESUME"):S.Cooldown>0.f?TEXT("RETURNING TO CHECKPOINT    +3s"):TEXT("ENTER   Launch circuit      F   Free flight      1-9   Jump to district");
        Write(Sub,W*.5f,H*.26f+82*U,1.17f,Gold,true);
        Write(TEXT("A / D    Turn      W    Climb      S    Dive      SPACE    Boost"),W*.5f,H*.26f+125*U,1.1f,White,true);
        DrawRect(Ink,0,H-30*U,W,30*U);
        Write(TEXT("Contains information licensed under the Open Government Licence \u2013 Toronto     |     open.toronto.ca/open-data-licence/"),W*.5f,H-25*U,.85f,White,true);
    }
}
