' ==============================================================================
' Script de création du raccourci Bureau pour le Simulateur de Décalage Horaire
' Dr Stéphane Horman
' ==============================================================================
Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

strDir = FSO.GetParentFolderName(WScript.ScriptFullName)
strDesktop = WshShell.SpecialFolders("Desktop")
strShortcutPath = strDesktop & "\Simulateur Décalage Horaire.lnk"

Set oShortcut = WshShell.CreateShortcut(strShortcutPath)
oShortcut.TargetPath = "wscript.exe"
oShortcut.Arguments = """" & strDir & "\Lancer-Simulateur.vbs"""
oShortcut.WorkingDirectory = strDir
oShortcut.Description = "Simulateur de Décalage Horaire - Dr Stéphane Horman"
If FSO.FileExists(strDir & "\icon.ico") Then
    oShortcut.IconLocation = strDir & "\icon.ico,0"
End If
oShortcut.Save

MsgBox "Le raccourci vers le Simulateur de Décalage Horaire a été créé sur votre Bureau avec succès !" & vbCrLf & vbCrLf & "Vous pouvez désormais lancer l'application directement depuis votre Bureau.", 64, "Simulateur Décalage Horaire"
