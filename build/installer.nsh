!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONEXCLAMATION "Do you also want to permanently delete the 'NEXUS AI SAVES' folder in your Documents? Select 'No' to keep all your saved files." /SD IDNO IDYES proceed_wipe_saves IDNO skip_wipe_saves
    proceed_wipe_saves:
      RMDir /r "$DOCUMENTS\NEXUS AI SAVES"
    skip_wipe_saves:
  ${endIf}
!macroend