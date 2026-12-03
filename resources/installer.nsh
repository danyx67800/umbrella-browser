!macro customUnInstall
  WriteRegStr HKCU "Software\Umbrella" "PendingOnboarding" "1"
!macroend
