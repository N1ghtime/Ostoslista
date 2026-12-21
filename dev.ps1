$root = Join-Path $env:LOCALAPPDATA 'OstoslistaSDK'
$env:JAVA_HOME = "$root\jdk"
$env:ANDROID_HOME = "$root\android"
$env:Path = "$root\mingit\cmd;$root\flutter\bin;$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:Path"
