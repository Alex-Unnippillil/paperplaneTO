#include "PaperBakeCommandlet.h"
#include "../PaperplaneTO/PaperData.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "AssetCompilingManager.h"
#include "Engine/TextureDefines.h"
#include "Materials/MaterialExpressionPixelDepth.h"
#include "UObject/GarbageCollection.h"
#include "Engine/StaticMesh.h"
#include "Engine/StaticMeshSourceData.h"
#include "Engine/Texture2D.h"
#include "ImageCore.h"
#include "ImageUtils.h"
#include "MaterialEditingLibrary.h"
#include "Materials/Material.h"
#include "Materials/MaterialExpressionCustom.h"
#include "Materials/MaterialExpressionTextureCoordinate.h"
#include "Materials/MaterialExpressionTextureObject.h"
#include "Materials/MaterialExpressionConstant3Vector.h"
#include "Materials/MaterialExpressionScalarParameter.h"
#include "Materials/MaterialExpressionVectorParameter.h"
#include "Materials/MaterialExpressionVertexColor.h"
#include "MeshDescription.h"
#include "MeshDescriptionBuilder.h"
#include "StaticMeshAttributes.h"
#include "Misc/PackageName.h"
#include "UObject/SavePackage.h"

IMPLEMENT_MODULE(FDefaultModuleImpl,PaperplaneTOEditor)
namespace
{
template<class T> T* CreateAsset(const FString& Key)
{
    UPackage* Package=CreatePackage(*(TEXT("/Game/TOBaked/")+Key));
    Package->FullyLoad();
    return NewObject<T>(Package,FName(*Key),RF_Public|RF_Standalone);
}
bool Save(UObject* Asset)
{
    FAssetRegistryModule::AssetCreated(Asset);
    UPackage* Package=Asset->GetOutermost();
    Package->MarkPackageDirty();
    const FString File=FPackageName::LongPackageNameToFilename(Package->GetName(),FPackageName::GetAssetPackageExtension());
    FSavePackageArgs Args;
    Args.TopLevelFlags=RF_Public|RF_Standalone;
    return UPackage::SavePackage(Package,Asset,*File,Args);
}
UTexture2D* Aerial(const TCHAR* Source,const TCHAR* Key)
{
    FImage Image;
    if (!FImageUtils::LoadImage(*PTO::Path(Source),Image)) return nullptr;
    Image.ChangeFormat(ERawImageFormat::BGRA8,EGammaSpace::sRGB);
    UTexture2D* Texture=CreateAsset<UTexture2D>(Key);
    Texture->Source.Init(Image.SizeX,Image.SizeY,1,1,TSF_BGRA8,Image.RawData.GetData());
    Texture->SRGB=true;
    Texture->AddressX=TA_Clamp;
    Texture->AddressY=TA_Clamp;
    // Do not pad the aerial raster. Its four UV edges are survey bounds.
    // Stretch only the storage grid, retaining normalized UV registration.
    Texture->PowerOfTwoMode=ETexturePowerOfTwoSetting::StretchToPowerOfTwo;
    Texture->MipGenSettings=TMGS_SimpleAverage;
    Texture->MaxTextureSize=8192;
    Texture->NeverStream=true;
    Texture->PostEditChange();
    return Save(Texture)?Texture:nullptr;
}
template<class T> T* Expression(UMaterial* Material,int32 X,int32 Y)
{
    return CastChecked<T>(UMaterialEditingLibrary::CreateMaterialExpression(Material,T::StaticClass(),X,Y));
}
// Single unlit pass. Depth testing occludes the streaks behind the glider,
// roofs and water. Vertex alpha tapers each triangle to a transparent tail.
UMaterial* MakeRain()
{
    UMaterial* Material=CreateAsset<UMaterial>(TEXT("M_PaperRain"));
    Material->PreEditChange(nullptr);
    Material->SetShadingModel(MSM_Unlit);
    Material->BlendMode=BLEND_Translucent;
    Material->bEnableResponsiveAA=true;
    Material->TwoSided=true;
    auto* Color=Expression<UMaterialExpressionConstant3Vector>(Material,-480,0);
    Color->Constant=FLinearColor(1.85f,2.35f,2.95f);
    auto* Tint=Expression<UMaterialExpressionVertexColor>(Material,-480,260);
    if (!UMaterialEditingLibrary::ConnectMaterialProperty(Color,FString(),MP_EmissiveColor) ||
        !UMaterialEditingLibrary::ConnectMaterialProperty(Tint,TEXT("A"),MP_Opacity)) return nullptr;
    Material->PostEditChange();
    return Save(Material)?Material:nullptr;
}
// UV0 provides local coordinates. UV1 encodes surface category and stable seed.
// The same shader is used by the runtime tile batches and baked Nanite tiles.
UMaterial* MakeMaterial(const PTO::Course& Route,UTexture2D* Local,UTexture2D* Metro,UTexture2D* Detail)
{
    UMaterial* Material=CreateAsset<UMaterial>(TEXT("M_PaperToronto"));
    Material->PreEditChange(nullptr);
    Material->TwoSided=true;
    Material->bUsedWithNanite=true;
    auto* Coord=Expression<UMaterialExpressionTextureCoordinate>(Material,-1300,-300);
    auto* Attribute=Expression<UMaterialExpressionTextureCoordinate>(Material,-1300,-120);
    Attribute->CoordinateIndex=1;
    auto* Tint=Expression<UMaterialExpressionVertexColor>(Material,-1300,80);
    auto* Clock=Expression<UMaterialExpressionScalarParameter>(Material,-1300,320);
    Clock->ParameterName=TEXT("WeatherSeconds");
    auto* Climate=Expression<UMaterialExpressionVectorParameter>(Material,-1300,1570);
    Climate->ParameterName=TEXT("WeatherFX");
    Climate->DefaultValue=FLinearColor(0.f,0.f,.14f);
    auto TextureNode=[&](UTexture2D* Tex,int32 Y)
    {
        auto* T=Expression<UMaterialExpressionTextureObject>(Material,-1300,Y);
        T->Texture=Tex; T->SamplerType=SAMPLERTYPE_Color; return T;
    };
    auto* Downtown=TextureNode(Local,510);
    auto* Regional=TextureNode(Metro,800);
    auto* Islands=TextureNode(Detail,1080);
    auto* Depth=Expression<UMaterialExpressionPixelDepth>(Material,-1300,1360);
    auto Output=[&](int32 Y,const FString& Code,ECustomMaterialOutputType Type,EMaterialProperty Property)
    {
        auto* Node=Expression<UMaterialExpressionCustom>(Material,-650,Y);
        Node->Code=Code; Node->OutputType=Type;
        Node->Inputs.Reset();
        auto Input=[&](const TCHAR* Pin,UMaterialExpression* Src)
        {
            FCustomInput& In=Node->Inputs.AddDefaulted_GetRef();
            In.InputName=FName(Pin);
            In.Input.Expression=Src;
            In.Input.OutputIndex=0;
        };
        Input(TEXT("FootprintUV"),Coord); Input(TEXT("LayoutUV"),Attribute);
        Input(TEXT("PanelTint"),Tint);
        Input(TEXT("DepthCM"),Depth);
        if (Property==MP_BaseColor)
        {
            Input(TEXT("LocalPhoto"),Downtown); Input(TEXT("RegionalPhoto"),Regional);
            Input(TEXT("IslandPhoto"),Islands);
        }
        Input(TEXT("WaveTime"),Clock);
        Input(TEXT("ClimateFX"),Climate);
        return UMaterialEditingLibrary::ConnectMaterialProperty(Node,FString(),Property);
    };
    const FString Prefix=TEXT(R"SHADER(
float2 p=FootprintUV.xy;
float kind=floor(LayoutUV.x+0.5);
float seed=LayoutUV.y;
float3 paint=PanelTint.rgb;
float rainAmount=ClimateFX.r;
float wetness=ClimateFX.g;
float breeze=ClimateFX.b;
float2 grid=p/float2(kind==1 ? (1.5+0.65*seed) : 3.4,kind==1 ? 3.65 : 3.1);
float2 cell=abs(frac(grid)-.5);
float2 halfPane=(kind==1) ? float2(.452,.39) : float2(.205,.28);
// Analytic distance filtering avoids a hard transition between window
// details and their integrated reflectance in distant skyline reflections.
float distanceM=max(.01,DepthCM*.01);
float detail=1.-smoothstep(550.,2350.,distanceM);
float aa=clamp(distanceM*.00022,.012,.36);
float2 edge=1.0-smoothstep(halfPane-aa,halfPane+aa,cell);
float pane=lerp(4.*halfPane.x*halfPane.y,edge.x*edge.y,detail);
float variation=lerp(.54,frac(sin(dot(floor(grid)+seed,float2(2.785,7.921)))*5394.2),detail);
float mullion=(1.-smoothstep(.0,aa+.016,abs(frac(grid.x)-.5)))*detail;
)SHADER");
    const auto& A=Route.aerial;
    const auto& B=Route.regional;
    const auto& C=Route.detail;
    const FString Projection=FString::Printf(
        TEXT("float2 auv=(p-float2(%.4f,%.4f))/float2(%.4f,%.4f);\nfloat2 buv=(p-float2(%.4f,%.4f))/float2(%.4f,%.4f);\nfloat2 cuv=(p-float2(%.4f,%.4f))/float2(%.4f,%.4f);\nfloat2 sizeM=float2(%.4f,%.4f);\n"),
        A[0],A[3],A[2]-A[0],A[1]-A[3],B[0],B[3],B[2]-B[0],B[1]-B[3],
        C[0],C[3],C[2]-C[0],C[1]-C[3],C[2]-C[0],C[3]-C[1]);
    // Animate leaf normals and tint without enabling per-vertex deformation
    // across thousands of static building and ground clusters.
    const FString Crown=TEXT(R"SHADER(
[branch] if (kind==14) {
    float crownPhase=seed*6.2831853;
    float2 leafUV=p+seed*float2(16.,7.);
    float sway=sin(WaveTime*1.74+crownPhase+leafUV.y*.53)+.32*sin(WaveTime*3.1+leafUV.x*1.7);
    leafUV+=float2(.09,.033)*sway*breeze*saturate(p.y*.10);
    float branches=sin(leafUV.x*3.1+sin(leafUV.y*2.77))*cos(leafUV.y*3.36+leafUV.x*1.12);
    float groupDetail=1.-smoothstep(90.,380.,distanceM);
    float leafDetail=1.-smoothstep(24.,90.,distanceM);
    float2 leaves=float2(sin(leafUV.x*28.+leafUV.y*16.+branches*2.),
                         cos(leafUV.y*35.-leafUV.x*9.+branches*3.));
)SHADER");
    if (!Output(-400,Prefix+Projection+Crown+TEXT(R"SHADER(
    float dapple=1.+.29*branches*groupDetail+.21*leaves.x*leaves.y*leafDetail;
    float3 leafTint=lerp(float3(.80,.94,1.09),float3(1.12,1.04,.87),seed);
    return paint*leafTint*dapple*(1.-.19*wetness);
}
if (kind==1 || kind==2) {
    float3 glass=lerp(float3(.024,.059,.093),paint*.36,variation);
    float bricks=1.-smoothstep(.0,.095,frac(p.y/.246));
    float3 wall=paint*(1.-.22*bricks*(1.-smoothstep(15.,90.,distanceM)));
    float spandrel=(1.-smoothstep(.10,.15,frac(grid.y)))*detail;
    if(kind==1) wall=lerp(wall*.65,paint*.27,spandrel);
    return lerp(wall,glass,pane*(1.-mullion*.6));
}
if (kind==4 || kind==5 || kind==10 || kind==3) {
    float inside=smoothstep(.0,.025,min(min(auv.x,auv.y),min(1.-auv.x,1.-auv.y)));
    float2 margin=min(cuv,1.-cuv)*sizeM;
    float fine=smoothstep(0.,95.,min(margin.x,margin.y));
    float3 a=Texture2DSample(LocalPhoto,LocalPhotoSampler,saturate(auv)).rgb;
    float3 b=Texture2DSample(RegionalPhoto,RegionalPhotoSampler,saturate(buv)).rgb;
    float3 c=Texture2DSample(IslandPhoto,IslandPhotoSampler,saturate(cuv)).rgb;
    float3 image=lerp(lerp(b,a,inside),c,fine);
    if(kind==3) return lerp(paint,image,.26)*(1.-.27*wetness);
    if(kind==10) return image*(1.-.23*wetness);
    return lerp(paint,image,kind==5?.79:.97);
}
if (kind==6) {
    float current=sin(dot(p,float2(.019,.011))+.34*sin(p.y*.08)+WaveTime*.064);
    return lerp(float3(.006,.027,.045),float3(.011,.064,.067),.5+.31*current)*(1.-.17*rainAmount);
}
if(kind==13) {
    float boards=smoothstep(0.,.07,frac(p.y/.27));
    return float3(.32,.227,.14)*(1.-.36*wetness)*lerp(.96,.65+.35*boards,1.-smoothstep(15.,110.,distanceM));
}
if (kind==7 || kind==8) {
    float lineMask=(abs(p.x-.5)<.013 && frac(p.y/11.)<.52) ? 1. : 0.;
    float side=(abs(abs(p.x-.5)-.44)<.009) ? 1. : 0.;
    return lerp(paint*(1.-.38*wetness),float3(.68,.65,.51),saturate(lineMask+side)*(1.-smoothstep(140.,690.,distanceM)));
}
if (kind==9) return (abs(abs(p.x-.5)-.27)<.035) ? float3(.32,.32,.30) : paint;
return paint;
)SHADER"),CMOT_Float3,MP_BaseColor)) return nullptr;
    if (!Output(-40,Prefix+TEXT(R"SHADER(
if (kind==1 || kind==2) return lerp(.73,.135+.125*variation,pane*(1.-.65*mullion));
if (kind==6) return .082+.053*breeze+.047*rainAmount+.082*smoothstep(85.,1450.,distanceM);
if (kind==14) return lerp(.77,.41,wetness);
if (kind==3) return lerp(.57,.35,wetness);
if (kind==7 || kind==8 || kind==10 || kind==13) {
    float drainage=.5+.25*sin(p.y*.43+sin(p.x*8.))+.25*sin(.9*p.y+1.7*p.x);
    return lerp(kind==7 || kind==8?.68:.86,.21+.17*drainage,wetness);
}
if (kind==12) return .74;
return .66;
)SHADER"),CMOT_Float1,MP_Roughness)) return nullptr;
    if (!Output(220,Prefix+TEXT(R"SHADER(
if (kind==11) return paint*24.;
if (kind==1 || kind==2) return float3(.61,.405,.195)*pane*smoothstep(.91,.965,variation);
return float3(0.,0.,0.);
)SHADER"),CMOT_Float3,MP_EmissiveColor)) return nullptr;
    // Water F0 near .02. The lit opaque surface reflects the scene through
    // Lumen, with ordinary dielectric response on the rest of the city.
    if (!Output(370,TEXT("return floor(LayoutUV.x+.5)==6 ? .25 : .5;"),CMOT_Float1,MP_Specular)) return nullptr;
    if (!Output(500,Prefix+Crown+TEXT(R"SHADER(
    float2 clump=float2(branches,.7*sin(leafUV.y*4.3+branches));
    return normalize(float3(.18*clump*groupDetail+.21*leaves*leafDetail,1.));
}
if (kind==6) {
    // Crossed swell, wind chop and capillary waves share world UVs. Filter
    // each band before it falls below pixel resolution at flight altitude.
    float2 swell=float2(cos(dot(p,float2(.147,.062))-WaveTime*.86),
                        sin(dot(p,float2(-.079,.215))+WaveTime*1.01));
    float2 chop=float2(sin(dot(p,float2(.68,.26))-WaveTime*1.87+swell.x*.57),
                       cos(dot(p,float2(.92,-.47))-WaveTime*2.24+swell.y*.78));
    float2 surface=.029*swell*(1.-smoothstep(1250.,5200.,distanceM))
                  +.041*chop*(1.-smoothstep(270.,1500.,distanceM));
    if (distanceM<390.) {
        float2 fine=float2(sin(dot(p,float2(4.3,1.74))-WaveTime*5.2+chop.y),
                           cos(dot(p,float2(2.1,-6.5))+WaveTime*6.8+chop.x));
        surface+=.022*fine*(1.-smoothstep(65.,390.,distanceM));
    }
    surface*=.64+1.26*breeze;
    if (rainAmount>.001 && distanceM<70.) {
        // Expanding rain rings. Offset the second layer and stagger births
        // per cell. The envelope vanishes before the moving rim reaches a seam.
        float2 spray=0.;
        [unroll] for (int layer=0;layer<2;++layer) {
            float2 q=p*(1.44+.59*layer)+float2(.61,.38)*layer;
            float3 h=frac(floor(q).xyx*float3(.1031,.11369,.13787));
            h+=dot(h,h.yzx+33.33);
            float3 rnd=frac((h.xxy+h.yzz)*h.zyx);
            float2 delta=frac(q)-(.38+.24*rnd.xy);
            float age=frac(WaveTime*(1.64+.28*layer)+rnd.z);
            float radius=length(delta);
            float ring=radius-.29*age;
            float amplitude=(1.-smoothstep(.0,.075,abs(ring)))*age*(1.-age);
            spray+=amplitude*sin(92.*ring)*delta/max(.001,radius);
        }
        surface+=.37*spray*rainAmount*(1.-smoothstep(15.,70.,distanceM));
    }
    return normalize(float3(surface,1.));
}
return float3(0.,0.,1.);
)SHADER"),CMOT_Float3,MP_Normal)) return nullptr;
    Material->PostEditChange();
    return Save(Material)?Material:nullptr;
}
bool Bake(const PTO::Mesh& Batch,const PTO::Record& Rec,UMaterial* Material)
{
    if (Batch.index.empty()) return true;
    UStaticMesh* Mesh=CreateAsset<UStaticMesh>(PTO::BakedKey(Rec.x,Rec.y));
    auto& Nanite=Mesh->GetNaniteSettings();
    Nanite.bEnabled=true;
    // Identical 0.5 cm grids and integral kilometre origins on both sides
    // of tile seams. Keep the source triangles and a small resident root.
    Nanite.PositionPrecision=1;
    Nanite.NormalPrecision=10;
    Nanite.TargetMinimumResidencyInKB=32;
    Nanite.TrimRelativeError=0.f;
    Nanite.KeepPercentTriangles=1.f;
    Nanite.FallbackRelativeError=.25f;
    Mesh->SetNumSourceModels(1);
    auto& Settings=Mesh->GetSourceModel(0).BuildSettings;
    Settings.bGenerateLightmapUVs=false;
    Settings.MaxLumenMeshCards=(Rec.x>=-4 && Rec.x<=4 && Rec.y>=-4 && Rec.y<=4)?48:24;
    Settings.bUseFullPrecisionUVs=true;
    Settings.bRecomputeNormals=false;
    Settings.bRecomputeTangents=true;
    const FName Slot(TEXT("Toronto"));
    Mesh->GetStaticMaterials().Add(FStaticMaterial(Material,Slot,Slot));
    FMeshDescription Desc;
    FStaticMeshAttributes Attr(Desc);
    Attr.Register();
    FMeshDescriptionBuilder Builder;
    Builder.SetMeshDescription(&Desc);
    Builder.SetNumUVLayers(2);
    const FPolygonGroupID Group=Builder.AppendPolygonGroup(Slot);
    const PTO::Vec Base{Rec.x*1000.,Rec.y*1000.,0.};
    TArray<FVertexInstanceID> Ids;
    Ids.Reserve(int32(Batch.verts.size()));
    for (const auto& V:Batch.verts)
    {
        const auto P=Builder.AppendVertex(PTO::Unreal(V.p-Base));
        const auto I=Builder.AppendInstance(P);
        const FLinearColor C=PTO::Tint(V.tint);
        Builder.SetInstanceNormal(I,PTO::Unreal(V.normal).GetSafeNormal());
        Builder.SetInstanceColor(I,FVector4f(C.R,C.G,C.B,1.f));
        Builder.SetInstanceUV(I,FVector2D(V.u,V.v),0);
        Builder.SetInstanceUV(I,FVector2D(double(V.surface),V.seed),1);
        Ids.Add(I);
    }
    for (size_t J=0;J<Batch.index.size();J+=3)
        Builder.AppendTriangle(Ids[Batch.index[J]],Ids[Batch.index[J+1]],Ids[Batch.index[J+2]],Group);
    UStaticMesh::FBuildMeshDescriptionsParams Params;
    Params.bFastBuild=false;
    Params.bCommitMeshDescription=true;
    Params.bBuildSimpleCollision=false;
    TArray<const FMeshDescription*> Sources{&Desc};
    return Mesh->BuildFromMeshDescriptions(Sources,Params) && Save(Mesh);
}
}

UPaperBakeCommandlet::UPaperBakeCommandlet()
{
    IsClient=false; IsEditor=true; IsServer=false; LogToConsole=true;
}
int32 UPaperBakeCommandlet::Main(const FString& Params)
{
    PTO::Data City;
    if (!City.Init()) { UE_LOG(LogTemp,Error,TEXT("Cannot open Toronto city archive")); return 1; }
    UTexture2D* Local=Aerial(TEXT("Toronto.jpg"),TEXT("T_Local"));
    UTexture2D* Metro=Aerial(TEXT("City.jpg"),TEXT("T_Regional"));
    UTexture2D* Detail=Aerial(TEXT("Islands.jpg"),TEXT("T_Islands"));
    if (!Local || !Metro || !Detail) { UE_LOG(LogTemp,Error,TEXT("Missing Toronto aerial images")); return 2; }
    UMaterial* Material=MakeMaterial(City.Route,Local,Metro,Detail);
    if (!Material || !MakeRain()) { UE_LOG(LogTemp,Error,TEXT("Could not build the Toronto or rain material")); return 3; }
    int32 Baked=0;
    if (!Params.Contains(TEXT("SkipBlocks")))
    {
        // Keep the master material and referenced textures alive when GC
        // reclaims previous groups of completed mesh packages.
        TArray<uint8> Samples;
        PTO::Canopy Canopy;
        if (!PTO::ReadPayload(Samples,TEXT("Canopy.bin")) || !PTO::readCanopy(PTO::Bytes(Samples),Canopy))
        {
            UE_LOG(LogTemp,Error,TEXT("Missing or invalid canopy data"));
            return 5;
        }
        Material->AddToRoot();
        for (const auto& Pair:City.Tiles)
        {
            const auto& Rec=Pair.Value;
            PTO::Tile Tile;
            if (!City.Decode(Rec,Tile))
            {
                Material->RemoveFromRoot();
                UE_LOG(LogTemp,Error,TEXT("Malformed cell %d,%d"),Rec.x,Rec.y);
                return 4;
            }
            Tile.terrain.append(Tile.buildings);
            const auto Trees=Canopy.find({Rec.x,Rec.y});
            if (Trees!=Canopy.end()) PTO::addCanopy(Tile.terrain,City.Dem,Trees->second);
            if (Tile.terrain.index.empty() || !Bake(Tile.terrain,Rec,Material))
            {
                Material->RemoveFromRoot();
                UE_LOG(LogTemp,Error,TEXT("Error baking tile %d, %d"),Rec.x,Rec.y);
                return 4;
            }
            if (++Baked%24==0)
            {
                FAssetCompilingManager::Get().FinishAllCompilation();
                CollectGarbage(RF_NoFlags);
                UE_LOG(LogTemp,Display,TEXT("Baked %d / %d city cells"),Baked,City.Tiles.Num());
            }
        }
        FAssetCompilingManager::Get().FinishAllCompilation();
        Material->RemoveFromRoot();
    }
    UE_LOG(LogTemp,Display,TEXT("PTO_BAKE_OK %d Nanite blocks"),Baked);
    return 0;
}
