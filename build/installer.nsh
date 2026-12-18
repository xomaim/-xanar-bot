!macro customUnWelcomePage
  !define MUI_UNWELCOMEPAGE_TITLE "Miku says goodbye..."
  !define MUI_UNWELCOMEPAGE_TEXT "Miku: Bye bye!$\r$\n$\r$\nThanks for using Xanardevbuild. It was fun having you here.$\r$\nSelect Next to continue uninstalling."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customUnInstall
  DetailPrint "Miku is waving goodbye..."
  Sleep 250
  DetailPrint "Goodbye from Xanardevbuild."
!macroend
