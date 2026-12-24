using UnrealBuildTool;
public class PaperplaneTOEditorTarget : TargetRules
{
    public PaperplaneTOEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("PaperplaneTO");
        if (Type == TargetType.Editor) ExtraModuleNames.Add("PaperplaneTOEditor");
    }
}
