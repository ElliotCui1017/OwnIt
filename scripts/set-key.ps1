# Run interactively on the computer hosting OwnIt.
$secret = Read-Host 'Agentaus API key (input hidden)' -AsSecureString
if ($secret.Length -eq 0) { throw 'No key entered.' }
$key = [System.Net.NetworkCredential]::new('', $secret).Password.Trim()
[Environment]::SetEnvironmentVariable('AGENTAUS_API_KEY', $key, 'User')
Remove-Variable key, secret
Write-Output 'Saved AGENTAUS_API_KEY for the current Windows user. Open a fresh terminal for npm start.'
