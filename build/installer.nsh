!macro customInstall
  ; Clean up legacy PRIME X SHADOW installation and shortcuts when upgrading to PRIME X CYBERCORE
  Delete "$DESKTOP\PRIME X SHADOW.lnk"
  Delete "$PROFILE\OneDrive\Desktop\PRIME X SHADOW.lnk"
  Delete "$SMPROGRAMS\PRIME X SHADOW.lnk"
  RMDir /r "$SMPROGRAMS\PRIME X SHADOW"

  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.primex.shadow" "UninstallString"
  ${If} $0 != ""
    ExecWait '$0 /S _?=$LOCALAPPDATA\Programs\PRIME X SHADOW'
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.primex.shadow"
  ${EndIf}

  ${If} ${FileExists} "$LOCALAPPDATA\Programs\PRIME X SHADOW\*.*"
    RMDir /r "$LOCALAPPDATA\Programs\PRIME X SHADOW"
  ${EndIf}
  ${If} ${FileExists} "$LOCALAPPDATA\Programs\prime-x-shadow\*.*"
    RMDir /r "$LOCALAPPDATA\Programs\prime-x-shadow"
  ${EndIf}
!macroend
