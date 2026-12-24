using UnrealBuildTool;
public class PaperplaneTOEditor : ModuleRules
{
    public PaperplaneTOEditor(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new [] { "Core", "CoreUObject", "Engine", "UnrealEd", "PaperplaneTO", "ImageCore", "MaterialEditor", "AssetRegistry", "MeshDescription", "MeshConversion", "StaticMeshDescription" });
    }
}
