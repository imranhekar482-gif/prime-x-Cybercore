!macro customInstall
  ; Clean up legacy PRIME X SHADOW installation (any install path via UUID registry key) and shortcuts
  Delete "$DESKTOP\PRIME X SHADOW.lnk"
  Delete "$PROFILE\OneDrive\Desktop\PRIME X SHADOW.lnk"
  Delete "$SMPROGRAMS\PRIME X SHADOW.lnk"
  RMDir /r "$SMPROGRAMS\PRIME X SHADOW"

  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\c1fa6d6e-e995-55fe-bfab-76cb9f9f80bc" "UninstallString"
  ${If} $0 != ""
    ExecWait '$0 /S'
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\c1fa6d6e-e995-55fe-bfab-76cb9f9f80bc"
  ${EndIf}

  ${If} ${FileExists} "$LOCALAPPDATA\Programs\PRIME X SHADOW\*.*"
    RMDir /r "$LOCALAPPDATA\Programs\PRIME X SHADOW"
  ${EndIf}
  ${If} ${FileExists} "$LOCALAPPDATA\Programs\prime-x-shadow\*.*"
    RMDir /r "$LOCALAPPDATA\Programs\prime-x-shadow"
  ${EndIf}

  ; Force fresh uncached Desktop & Start Menu shortcut icon pointing to cybercore-v2.ico
  Delete "$DESKTOP\PRIME X CYBERCORE.lnk"
  CreateShortCut "$DESKTOP\PRIME X CYBERCORE.lnk" "$INSTDIR\PRIME X CYBERCORE.exe" "" "$INSTDIR\resources\build\cybercore-v2.ico" 0
  ${If} ${FileExists} "$PROFILE\OneDrive\Desktop\*.*"
    Delete "$PROFILE\OneDrive\Desktop\PRIME X CYBERCORE.lnk"
    CreateShortCut "$PROFILE\OneDrive\Desktop\PRIME X CYBERCORE.lnk" "$INSTDIR\PRIME X CYBERCORE.exe" "" "$INSTDIR\resources\build\cybercore-v2.ico" 0
  ${EndIf}
  Delete "$SMPROGRAMS\PRIME X CYBERCORE.lnk"
  CreateShortCut "$SMPROGRAMS\PRIME X CYBERCORE.lnk" "$INSTDIR\PRIME X CYBERCORE.exe" "" "$INSTDIR\resources\build\cybercore-v2.ico" 0
!macroend
