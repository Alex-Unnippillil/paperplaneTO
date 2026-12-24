using UnrealBuildTool;
public class PaperplaneTO : ModuleRules
{
    public PaperplaneTO(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new [] { "Core", "CoreUObject", "Engine", "InputCore", "ProceduralMeshComponent", "Json" });
    }
}
