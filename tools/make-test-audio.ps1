# Makes the spoken test set in tests/audio with Windows' built-in voices (16 kHz, mono, 16-bit).
# Synthetic voices are clean and easy; they test the whole pipeline (audio -> Silero VAD -> Parakeet ->
# intent), not real-world accuracy. Real-world accuracy comes from the Echo Notes benchmarks.
# Run: powershell -ExecutionPolicy Bypass -File tools/make-test-audio.ps1
Add-Type -AssemblyName System.Speech
$out = Join-Path $PSScriptRoot '..\tests\audio'
New-Item -ItemType Directory -Force $out | Out-Null
$cases = Get-Content (Join-Path $out 'cases.json') -Raw | ConvertFrom-Json
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
foreach ($c in $cases) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($c.voice)
  $s.Rate = -1   # a little slower, like an older speaker
  $s.SetOutputToWaveFile((Join-Path $out $c.file), $fmt)
  $s.Speak($c.text)
  $s.Dispose()
  Write-Output "$($c.file): $($c.text)"
}
