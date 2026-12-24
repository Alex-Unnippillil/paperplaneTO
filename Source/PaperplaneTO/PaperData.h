#pragma once
#include "CoreMinimal.h"
#include "Dom/JsonObject.h"
#include "HAL/FileManager.h"
#include "Serialization/Archive.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Misc/Compression.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "PaperGeometry.h"

namespace PTO
{
inline FVector Unreal(Vec p) { return FVector(p.y*100.,p.x*100.,p.z*100.); }
inline FLinearColor Tint(uint32_t rgb)
{
    return FLinearColor::FromSRGBColor(FColor(uint8(rgb>>16),uint8(rgb>>8),uint8(rgb),255));
}
inline FString BakedKey(int x,int y)
{
    auto Axis=[](int a){ return FString::Printf(TEXT("%s%d"),a<0?TEXT("W"):TEXT("E"),FMath::Abs(a)); };
    return FString(TEXT("City_"))+Axis(x)+TEXT("_")+Axis(y);
}
inline FString AssetPath(const FString& Key) { return TEXT("/Game/TOBaked/")+Key+TEXT(".")+Key; }
inline FString Path(const TCHAR* File) { return FPaths::Combine(FPaths::ProjectContentDir(),TEXT("City"),File); }
inline Reader Bytes(const TArray<uint8>& Data) {return {Data.GetData(),size_t(Data.Num())};}

// PTO1 offsets address an exact concatenation of the shards. Read only the
// archive payload so no per-file padding can get inserted between zlib streams.
inline bool ReadPayload(TArray<uint8>& Out,const TCHAR* File)
{
    TUniquePtr<FArchive> Handle(IFileManager::Get().CreateFileReader(*Path(File),0));
    if (!Handle) return false;
    const int64 BytesOnDisk=Handle->TotalSize();
    if (BytesOnDisk<=0 || BytesOnDisk>256*1024*1024) return false;
    Out.SetNumUninitialized(int32(BytesOnDisk));
    Handle->Serialize(Out.GetData(),BytesOnDisk);
    return Handle->Close() && !Handle->IsError();
}

struct Data
{
    TArray<uint8> Archive;
    Terrain Dem;
    Course Route;
    TArray<FString> Areas;
    TArray<Vec> Spawns;
    TMap<FIntPoint,Record> Tiles;
    bool Init()
    {
        TArray<uint8> Raw;
        FString Json;
        TSharedPtr<FJsonObject> Object;
        if (!ReadPayload(Raw,TEXT("Terrain.bin")) || !Dem.load(Bytes(Raw)) ||
            !FFileHelper::LoadFileToString(Json,*Path(TEXT("Route.json"))) ||
            !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json),Object) || !Object.IsValid() ||
            !ReadPayload(Archive,TEXT("Toronto.0.bin"))) return false;
        // Each third is kept small enough to clone through ordinary Git clients.
        Archive.Reserve(Archive.Num()*3);
        for (const TCHAR* Chunk : {TEXT("Toronto.1.bin"), TEXT("Toronto.2.bin")})
        {
            Raw.Reset();
            if (!ReadPayload(Raw,Chunk)) return false;
            Archive.Append(Raw);
        }
        std::vector<Record> Index;
        if (!readIndex(Bytes(Archive),Index)) return false;
        for (Record Row:Index) Tiles.Add(FIntPoint(Row.x,Row.y),Row);
        auto LoadPoint=[](const TArray<TSharedPtr<FJsonValue>>& A)
        {
            return A.Num()<2?Vec{}:Vec{A[0]->AsNumber(),A[1]->AsNumber(),A.Num()>2?A[2]->AsNumber():0.};
        };
        Route.start=LoadPoint(Object->GetArrayField(TEXT("start")));
        Route.dome=LoadPoint(Object->GetArrayField(TEXT("rogers")));
        Route.radius=Object->GetNumberField(TEXT("radius"));
        for (const auto& Item:Object->GetArrayField(TEXT("gates"))) Route.gates.push_back(LoadPoint(Item->AsArray()));
        for (const auto& Item:Object->GetArrayField(TEXT("spawns"))) Spawns.Add(LoadPoint(Item->AsArray()));
        for (const auto& Item:Object->GetArrayField(TEXT("areas"))) Areas.Add(Item->AsString());
        const auto& Local=Object->GetArrayField(TEXT("ortho"));
        const auto& Regional=Object->GetArrayField(TEXT("regional"));
        const auto& Detail=Object->GetArrayField(TEXT("detail"));
        if (Local.Num()!=4 || Regional.Num()!=4 || Detail.Num()!=4) return false;
        for (int K=0;K<4;++K)
        {
            Route.aerial[K]=Local[K]->AsNumber(); Route.regional[K]=Regional[K]->AsNumber();
            Route.detail[K]=Detail[K]->AsNumber();
        }
        for (const auto& Bounds:{Route.aerial,Route.regional,Route.detail})
            if (!(Bounds[0]<Bounds[2] && Bounds[1]<Bounds[3])) return false;
        return Route.radius>0 && !Route.gates.empty() && Spawns.Num()>0 && Spawns.Num()==Areas.Num();
    }
    bool Decode(const Record& Row,Tile& Out,bool bBuild=true) const
    {
        TArray<uint8> Raw;
        Raw.SetNumUninitialized(Row.raw);
        return FCompression::UncompressMemory(NAME_Zlib,Raw.GetData(),Row.raw,Archive.GetData()+Row.offset,Row.compressed,COMPRESS_NoFlags,0)
            && Out.decode(Bytes(Raw),Row,Dem,bBuild);
    }
};
}
