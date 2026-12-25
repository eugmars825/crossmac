!macro customInit
  IfSilent _crossmac_skip_old_prompt

  Push $R0
  Push $R1
  Push $R2

  StrCpy $R0 ""
  StrCpy $R1 ""

  ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
  ${If} $R0 != ""
    ReadRegStr $R1 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
  ${EndIf}

  !ifdef UNINSTALL_REGISTRY_KEY_2
    ${If} $R0 == ""
      ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY_2}" "UninstallString"
      ${If} $R0 != ""
        ReadRegStr $R1 HKCU "${UNINSTALL_REGISTRY_KEY_2}" "DisplayVersion"
      ${EndIf}
    ${EndIf}
  !endif

  ${If} $R0 == ""
    ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    ${If} $R0 != ""
      ReadRegStr $R1 HKLM "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ${EndIf}
  ${EndIf}

  !ifdef UNINSTALL_REGISTRY_KEY_2
    ${If} $R0 == ""
      ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY_2}" "UninstallString"
      ${If} $R0 != ""
        ReadRegStr $R1 HKLM "${UNINSTALL_REGISTRY_KEY_2}" "DisplayVersion"
      ${EndIf}
    ${EndIf}
  !endif

  ClearErrors

  ${If} $R0 != ""
    ${If} $R1 != ""
      StrCpy $R2 "CrossMac v$R1 is already installed on this computer.$\r$\n$\r$\nClick OK to uninstall the old version and install CrossMac v${VERSION}.$\r$\nYour bottles and macOS runtime data will be kept."
    ${Else}
      StrCpy $R2 "An existing version of CrossMac is already installed on this computer.$\r$\n$\r$\nClick OK to uninstall the old version and install CrossMac v${VERSION}.$\r$\nYour bottles and macOS runtime data will be kept."
    ${EndIf}

    MessageBox MB_OKCANCEL|MB_ICONQUESTION|MB_TOPMOST "$R2" /SD IDOK IDOK _crossmac_ok_continue
    Pop $R2
    Pop $R1
    Pop $R0
    Abort

    _crossmac_ok_continue:
  ${EndIf}

  Pop $R2
  Pop $R1
  Pop $R0

  _crossmac_skip_old_prompt:
!macroend
