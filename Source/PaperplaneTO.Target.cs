using UnrealBuildTool;
public class PaperplaneTOTarget : TargetRules
{
    public PaperplaneTOTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("PaperplaneTO");
        if (Type == TargetType.Editor) ExtraModuleNames.Add("PaperplaneTOEditor");
    }
}
