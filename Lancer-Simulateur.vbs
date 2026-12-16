' ==============================================================================
' LANCEUR D'APPLICATION AUTONOME SANS CONSOLE (Fenêtre Logicielle Dédiée)
' Simulateur Décalage Horaire - Dr Stéphane Horman
' ==============================================================================
Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

strDir = FSO.GetParentFolderName(WScript.ScriptFullName)
strAppPath = strDir & "\index.html"

' Recherche de Microsoft Edge
strEdge1 = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
strEdge2 = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
strEdge3 = WshShell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Microsoft\Edge\Application\msedge.exe"

' Recherche de Google Chrome
strChrome1 = "C:\Program Files\Google\Chrome\Application\chrome.exe"
strChrome2 = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
strChrome3 = WshShell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe"

strExe = ""
If FSO.FileExists(strEdge1) Then
    strExe = strEdge1
ElseIf FSO.FileExists(strEdge2) Then
    strExe = strEdge2
ElseIf FSO.FileExists(strEdge3) Then
    strExe = strEdge3
ElseIf FSO.FileExists(strChrome1) Then
    strExe = strChrome1
ElseIf FSO.FileExists(strChrome2) Then
    strExe = strChrome2
ElseIf FSO.FileExists(strChrome3) Then
    strExe = strChrome3
End If

If strExe <> "" Then
    ' Encodage sécurisé de l'URL pour gérer les espaces dans les chemins
    strUrl = "file:///" & Replace(Replace(strAppPath, "\", "/"), " ", "%20")
    ' Lance en mode application autonome avec dimensions optimisées (fenêtre propre sans barre d'adresse ni onglets)
    strCmd = """" & strExe & """ --app=""" & strUrl & """ --window-size=1440,900"
    WshShell.Run strCmd, 1, False
Else
    ' Repli standard
    WshShell.Run """" & strAppPath & """", 1, False
End If
