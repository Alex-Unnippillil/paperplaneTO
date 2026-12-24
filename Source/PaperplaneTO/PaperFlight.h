#pragma once
#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "GameFramework/Pawn.h"
#include "PaperFlight.generated.h"

class UCameraComponent;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class USkyAtmosphereComponent;
class USkyLightComponent;
class UMaterialInterface;
class UProceduralMeshComponent;
struct FPaperScene;

UCLASS()
class APaperFlightMode final : public AGameModeBase
{
    GENERATED_BODY()
public:
    APaperFlightMode();
    virtual void RestartPlayer(AController* NewPlayer) override;
};

UCLASS()
class APaperFlightPawn final : public APawn
{
    GENERATED_BODY()
public:
    APaperFlightPawn();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
private:
    friend class APaperFlightHUD;
    UPROPERTY() TObjectPtr<UCameraComponent> Chase;
    UPROPERTY() TObjectPtr<UProceduralMeshComponent> Plane;
    UPROPERTY() TObjectPtr<UProceduralMeshComponent> Hoop;
    UPROPERTY() TObjectPtr<UMaterialInterface> Paint;
    UPROPERTY() TObjectPtr<UDirectionalLightComponent> Sun;
    UPROPERTY() TObjectPtr<UExponentialHeightFogComponent> Haze;
    UPROPERTY() TObjectPtr<USkyAtmosphereComponent> Air;
    UPROPERTY() TObjectPtr<USkyLightComponent> Sky;
    UPROPERTY() TObjectPtr<UProceduralMeshComponent> Rain;
    TSharedPtr<FPaperScene> Scene;
    void UpdateWeather(double Dt);
    void UpdateRain();
    void FrameCamera(double Dt);
    void Stream();
    void ResetFlight(bool bFree,int32 Area);
};

UCLASS()
class APaperFlightHUD final : public AHUD
{
    GENERATED_BODY()
public:
    virtual void DrawHUD() override;
};
