!macro customUnWelcomePage
  !define MUI_UNWELCOMEPAGE_TITLE "Miku says goodbye..."
  !define MUI_UNWELCOMEPAGE_TEXT "Miku is waving goodbye!$\r$\n$\r$\nThanks for using Xanardevbuild. Select Next to continue uninstalling."
  !define MUI_UNWELCOMEPAGE_BITMAP "${__FILEDIR__}\\miku-goodbye.bmp"
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customUnInstall
  DetailPrint "Miku is waving goodbye..."
  Sleep 250
  DetailPrint "Goodbye from Xanardevbuild."
!macroend
