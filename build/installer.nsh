!macro customUnWelcomePage
  !define MUI_UNWELCOMEPAGE_TITLE "Before Miku flies away..."
  !define MUI_UNWELCOMEPAGE_TEXT "You're about to remove Xanardevbuild from this computer.$\r$\n$\r$\nContinue to uninstall? Miku will say goodbye."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customUnInstall
  DetailPrint "Miku is waving goodbye..."
  Sleep 250
  DetailPrint "Goodbye from Xanardevbuild."
!macroend
