!macro NSIS_HOOK_PREINSTALL
  nsExec::ExecToLog 'taskkill /F /IM zeta-daemon.exe'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::ExecToLog 'taskkill /F /IM zeta-daemon.exe'
!macroend

; When the user ticks "Delete the application data" (and this is a real uninstall, not an
; update), also remove ~/.zetacode: the daemon database, scratchpad and the isolated
; provider sign-in profiles ZetaCode created. Provider CLIs' own default logins are untouched.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    RMDir /r "$PROFILE\.zetacode"
  ${EndIf}
!macroend
