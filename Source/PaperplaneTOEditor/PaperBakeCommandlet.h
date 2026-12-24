#pragma once
#include "CoreMinimal.h"
#include "Commandlets/Commandlet.h"
#include "PaperBakeCommandlet.generated.h"

UCLASS()
class UPaperBakeCommandlet final : public UCommandlet
{
    GENERATED_BODY()
public:
    UPaperBakeCommandlet();
    virtual int32 Main(const FString& Params) override;
};
