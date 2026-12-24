#include "PaperBakeCommandlet.h"
#include "../PaperplaneTO/PaperData.h"
#include "AssetRegistry/AssetRegistryModule.h"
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
#include "Materials/MaterialExpressionTime.h"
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
    Texture->NeverStream=true;
    Texture->PostEditChange();
    return Save(Texture)?Texture:nullptr;
}
template<class T> T* Expression(UMaterial* Material,int32 X,int32 Y)
{
    return CastChecked<T>(UMaterialEditingLibrary::CreateMaterialExpression(Material,T::StaticClass(),X,Y));
}
// All procedural UVs are measured in metres. UV1 encodes surface category and block seed.
// The same shader is used by the runtime tile batches and baked Nanite tiles.
UMaterial* MakeMaterial(const PTO::Course& Route,UTexture2D* Local,UTexture2D* Metro)
{
    UMaterial* Material=CreateAsset<UMaterial>(TEXT("M_PaperToronto"));
    Material->PreEditChange(nullptr);
    Material->TwoSided=true;
    Material->bUsedWithNanite=true;
    auto* Coord=Expression<UMaterialExpressionTextureCoordinate>(Material,-1300,-300);
    auto* Attribute=Expression<UMaterialExpressionTextureCoordinate>(Material,-1300,-120);
    Attribute->CoordinateIndex=1;
    auto* Tint=Expression<UMaterialExpressionVertexColor>(Material,-1300,80);
    auto* Clock=Expression<UMaterialExpressionTime>(Material,-1300,320);
    auto TextureNode=[&](UTexture2D* Tex,int32 Y)
    {
        auto* T=Expression<UMaterialExpressionTextureObject>(Material,-1300,Y);
        T->Texture=Tex; T->SamplerType=SAMPLERTYPE_Color; return T;
    };
    auto* Downtown=TextureNode(Local,510);
    auto* Regional=TextureNode(Metro,800);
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
        if (Property==MP_BaseColor) { Input(TEXT("LocalPhoto"),Downtown); Input(TEXT("RegionalPhoto"),Regional); }
        if (Property==MP_Normal) Input(TEXT("WaveTime"),Clock);
        return UMaterialEditingLibrary::ConnectMaterialProperty(Node,FString(),Property);
    };
    const FString Prefix=TEXT(R"SHADER(
float2 p=FootprintUV.xy;
float kind=floor(LayoutUV.x+0.5);
float seed=LayoutUV.y;
float3 paint=PanelTint.rgb;
float2 grid=p/float2(kind==1 ? (1.5+0.65*seed) : 3.4,kind==1 ? 3.65 : 3.1);
float2 cell=abs(frac(grid)-.5);
float2 halfPane=(kind==1) ? float2(.452,.39) : float2(.205,.28);
float2 edge=1.0-smoothstep(halfPane-.018,halfPane+.018,cell);
float pane=edge.x*edge.y;
float variation=frac(sin(dot(floor(grid)+seed,float2(2.785,7.921)))*5394.2);
)SHADER");
    const auto& A=Route.aerial;
    const auto& B=Route.regional;
    const FString Projection=FString::Printf(
        TEXT("float2 auv=(p-float2(%.4f,%.4f))/float2(%.4f,%.4f);\nfloat2 buv=(p-float2(%.4f,%.4f))/float2(%.4f,%.4f);\n"),
        A[0],A[3],A[2]-A[0],A[1]-A[3],B[0],B[3],B[2]-B[0],B[1]-B[3]);
    if (!Output(-400,Prefix+Projection+TEXT(R"SHADER(
if (kind==1 || kind==2) {
    float3 glass=lerp(float3(.035,.085,.118),paint*.52,variation);
    float3 wall=paint*(.86+.14*smoothstep(.012,.045,frac(p.y/.24)));
    return lerp(wall,glass,pane);
}
if (kind==3) return paint*(.9+.1*smoothstep(.005,.02,frac(p.x/4.)));
if (kind==4 || kind==5) {
    float inside=smoothstep(.0,.025,min(min(auv.x,auv.y),min(1.-auv.x,1.-auv.y)));
    float3 a=Texture2DSample(LocalPhoto,LocalPhotoSampler,saturate(auv)).rgb;
    float3 b=Texture2DSample(RegionalPhoto,RegionalPhotoSampler,saturate(buv)).rgb;
    float3 image=lerp(b,a,inside);
    return lerp(paint,image,kind==5?.74:.94);
}
if (kind==7 || kind==8 || kind==10) {
    float lineMask=(abs(p.x-.5)<.013 && frac(p.y/11.)<.52) ? 1. : 0.;
    float side=(abs(abs(p.x-.5)-.44)<.009) ? 1. : 0.;
    return lerp(paint,float3(.68,.65,.51),saturate(lineMask+side));
}
if (kind==9) return (abs(abs(p.x-.5)-.27)<.035) ? float3(.32,.32,.30) : paint;
return paint;
)SHADER"),CMOT_Float3,MP_BaseColor)) return nullptr;
    if (!Output(-40,Prefix+TEXT(R"SHADER(
if (kind==1 || kind==2) return lerp(.73,.16+.14*variation,pane);
if (kind==6) return .18;
if (kind==12) return .74;
return .66;
)SHADER"),CMOT_Float1,MP_Roughness)) return nullptr;
    if (!Output(220,Prefix+TEXT(R"SHADER(
if (kind==11) return paint*24.;
if ((kind==1 || kind==2) && variation>.947) return float3(.67,.4,.13)*pane;
return float3(0.,0.,0.);
)SHADER"),CMOT_Float3,MP_EmissiveColor)) return nullptr;
    if (!Output(500,Prefix+TEXT(R"SHADER(
if (kind==6) {
    float wave=sin(dot(p,float2(.64,.28))+WaveTime*1.19)+.4*cos(dot(p,float2(2.6,1.1))-WaveTime*2.);
    float crest=sin(dot(p,float2(.49,-.12))+WaveTime*.83)+.24*sin(p.x*3.4-WaveTime*.64);
    return normalize(float3(.077*wave,.055*crest,1.));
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
    Mesh->GetNaniteSettings().bEnabled=true;
    Mesh->SetNumSourceModels(1);
    auto& Settings=Mesh->GetSourceModel(0).BuildSettings;
    Settings.bGenerateLightmapUVs=false;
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
    if (!Local || !Metro) { UE_LOG(LogTemp,Error,TEXT("Missing Toronto aerial images")); return 2; }
    UMaterial* Material=MakeMaterial(City.Route,Local,Metro);
    if (!Material) { UE_LOG(LogTemp,Error,TEXT("Could not build the Toronto material")); return 3; }
    int32 Baked=0;
    if (!Params.Contains(TEXT("SkipBlocks")))
    {
        for (const auto& Pair:City.Tiles)
        {
            const auto& Rec=Pair.Value;
            if (Rec.x < -1 || Rec.x > 1 || Rec.y < -1 || Rec.y > 1) continue;
            PTO::Tile Tile;
            if (!City.Decode(Rec,Tile) || !Bake(Tile.buildings,Rec,Material))
            {
                UE_LOG(LogTemp,Error,TEXT("Error baking tile %d, %d"),Rec.x,Rec.y);
                return 4;
            }
            if (!Tile.buildings.index.empty()) ++Baked;
        }
    }
    UE_LOG(LogTemp,Display,TEXT("PTO_BAKE_OK %d Nanite blocks"),Baked);
    return 0;
}
