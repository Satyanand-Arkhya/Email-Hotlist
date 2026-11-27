# Makes PDF copies of all project documents, next to the originals:
#   PRD – Arkhya Tech Email Portal.docx  -> PRD – Arkhya Tech Email Portal.pdf   (Microsoft Word)
#   Project Plan, Test Cases, deployment guide -> .pdf                        (email-portal/scripts/docs-pdf.mjs)
#
#   powershell -ExecutionPolicy Bypass -File docs-pdf.ps1
#
# Run it after any document changes, so the PDF copies stay the same as the originals.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

# PRD: opened read-only in Word and saved as PDF (wdExportFormatPDF = 17), then Word is closed.
$docx = Get-ChildItem -LiteralPath $root -Filter "PRD*.docx" | Where-Object { $_.Name -notlike '~$*' } | Select-Object -First 1
if ($docx) {
    $pdf = [System.IO.Path]::ChangeExtension($docx.FullName, ".pdf")
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    try {
        $doc = $word.Documents.Open($docx.FullName, $false, $true)  # (file, confirm conversions, read-only)
        $doc.ExportAsFixedFormat($pdf, 17)
        $doc.Close($false)
        Write-Output "wrote $([System.IO.Path]::GetFileName($pdf))"
    } finally {
        $word.Quit()
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word)
    }
}

# Markdown documents.
Push-Location (Join-Path $root "email-portal")
try { node scripts/docs-pdf.mjs } finally { Pop-Location }
