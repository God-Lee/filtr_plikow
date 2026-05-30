param(
  [Parameter(Mandatory = $true)]
  [string]$OutputPath,
  [Parameter(Mandatory = $true)]
  [string]$DataPath
)

$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression

function Escape-XmlText {
  param([string]$Value)

  if ($null -eq $Value) {
    return ""
  }

  return [System.Security.SecurityElement]::Escape($Value)
}

function Get-ColumnName {
  param([int]$Index)

  $name = ""
  while ($Index -gt 0) {
    $Index -= 1
    $name = [char](65 + ($Index % 26)) + $name
    $Index = [Math]::Floor($Index / 26)
  }

  return $name
}

function New-InlineStringCell {
  param(
    [string]$Reference,
    [string]$Value
  )

  $escaped = Escape-XmlText $Value
  return "<c r=`"$Reference`" t=`"inlineStr`"><is><t xml:space=`"preserve`">$escaped</t></is></c>"
}

function New-WorksheetXml {
  param(
    [array]$Rows,
    [array]$Headers,
    [array]$Properties,
    [array]$Widths
  )

  $rowCount = @($Rows).Count + 1
  $columnCount = @($Headers).Count
  $lastColumn = Get-ColumnName $columnCount
  $dimension = "A1:$lastColumn$rowCount"
  $sheetRows = [System.Collections.Generic.List[string]]::new()

  $headerCells = [System.Collections.Generic.List[string]]::new()
  for ($columnIndex = 1; $columnIndex -le $columnCount; $columnIndex += 1) {
    $reference = "$(Get-ColumnName $columnIndex)1"
    $headerCells.Add((New-InlineStringCell -Reference $reference -Value $Headers[$columnIndex - 1]))
  }
  $headerText = $headerCells -join ""
  $sheetRows.Add("<row r=`"1`">${headerText}</row>")

  $rowIndex = 2
  foreach ($row in @($Rows)) {
    $cells = [System.Collections.Generic.List[string]]::new()
    for ($columnIndex = 1; $columnIndex -le $columnCount; $columnIndex += 1) {
      $propertyName = $Properties[$columnIndex - 1]
      $reference = "$(Get-ColumnName $columnIndex)$rowIndex"
      $cells.Add((New-InlineStringCell -Reference $reference -Value ([string]$row.$propertyName)))
    }

    $cellText = $cells -join ""
    $sheetRows.Add("<row r=`"$rowIndex`">${cellText}</row>")
    $rowIndex += 1
  }

  $columnXml = [System.Collections.Generic.List[string]]::new()
  for ($columnIndex = 1; $columnIndex -le $columnCount; $columnIndex += 1) {
    $width = if ($columnIndex -le @($Widths).Count) { $Widths[$columnIndex - 1] } else { 18 }
    $columnXml.Add("<col min=`"$columnIndex`" max=`"$columnIndex`" width=`"$width`" customWidth=`"1`"/>")
  }

  return @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="$dimension"/>
  <sheetViews>
    <sheetView workbookViewId="0"/>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>
    $($columnXml -join "`n    ")
  </cols>
  <sheetData>
    $($sheetRows -join "`n    ")
  </sheetData>
  <autoFilter ref="$dimension"/>
</worksheet>
"@
}

$data = Get-Content -Raw -Encoding UTF8 $DataPath | ConvertFrom-Json

$combinationHeaders = @(
  "Klucz kombinacji", "Liczba plikow", "Liczba projektow", "Projekty", "Fazy",
  "Branza", "Typ", "Poziom", "Budynki", "Nr rysunku", "Rewizje", "Statusy",
  "Foldery", "Przyklady plikow", "Proponowany opis", "Aliasy wyszukiwania", "Komentarz"
)
$combinationProperties = @(
  "combinationKey", "count", "projectCount", "projects", "phases",
  "disciplineCode", "documentType", "level", "buildings", "drawingNumbers", "revisions", "statuses",
  "folders", "examples", "proposedHumanLabel", "searchAliases", "comment"
)
$combinationWidths = @(22, 12, 14, 36, 18, 12, 12, 12, 14, 20, 16, 16, 22, 52, 30, 34, 34)

$codeHeaders = @(
  "Sekcja", "Kod", "Liczba plikow", "Kombinacje", "Przyklady plikow",
  "Proponowana etykieta", "Aliasy wyszukiwania", "Komentarz"
)
$codeProperties = @(
  "sectionLabel", "code", "count", "combinations", "examples",
  "proposedLabel", "searchAliases", "comment"
)
$codeWidths = @(20, 12, 12, 48, 52, 30, 34, 34)

$proposalHeaders = @(
  "Klucz kombinacji", "Branza", "Typ", "Poziom", "Proponowany opis", "Aliasy wyszukiwania", "Komentarz"
)
$proposalProperties = @(
  "combinationKey", "disciplineCode", "documentType", "level", "proposedHumanLabel", "searchAliases", "comment"
)
$proposalWidths = @(22, 12, 12, 12, 34, 34, 40)

$instructionHeaders = @("Temat", "Opis")
$instructionProperties = @("topic", "value")
$instructionWidths = @(22, 96)

$worksheets = [ordered]@{
  "sheet1.xml" = New-WorksheetXml -Rows @($data.combinations) -Headers $combinationHeaders -Properties $combinationProperties -Widths $combinationWidths
  "sheet2.xml" = New-WorksheetXml -Rows @($data.codes) -Headers $codeHeaders -Properties $codeProperties -Widths $codeWidths
  "sheet3.xml" = New-WorksheetXml -Rows @($data.proposals) -Headers $proposalHeaders -Properties $proposalProperties -Widths $proposalWidths
  "sheet4.xml" = New-WorksheetXml -Rows @($data.instructions) -Headers $instructionHeaders -Properties $instructionProperties -Widths $instructionWidths
}

$contentTypeOverrides = [System.Collections.Generic.List[string]]::new()
for ($index = 1; $index -le 4; $index += 1) {
  $contentTypeOverrides.Add("<Override PartName=`"/xl/worksheets/sheet$index.xml`" ContentType=`"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml`"/>")
}

$contentTypesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  $($contentTypeOverrides -join "`n  ")
</Types>
"@

$rootRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>
"@

$workbookXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Braki kombinacji" sheetId="1" r:id="rId1"/>
    <sheet name="Kody" sheetId="2" r:id="rId2"/>
    <sheet name="Propozycje" sheetId="3" r:id="rId3"/>
    <sheet name="Instrukcja" sheetId="4" r:id="rId4"/>
  </sheets>
</workbook>
"@

$workbookRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
</Relationships>
"@

$utf8WithBom = [System.Text.UTF8Encoding]::new($true)

$outputDirectory = Split-Path -Parent $OutputPath
if ($outputDirectory -and -not (Test-Path $outputDirectory)) {
  New-Item -ItemType Directory -Path $outputDirectory | Out-Null
}

if (Test-Path $OutputPath) {
  Remove-Item $OutputPath -Force
}

$fileStream = [System.IO.File]::Open($OutputPath, [System.IO.FileMode]::CreateNew)
try {
  $archive = [System.IO.Compression.ZipArchive]::new($fileStream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
  try {
    $entries = [ordered]@{
      "[Content_Types].xml" = $contentTypesXml
      "_rels/.rels" = $rootRelsXml
      "xl/workbook.xml" = $workbookXml
      "xl/_rels/workbook.xml.rels" = $workbookRelsXml
    }

    foreach ($worksheetName in $worksheets.Keys) {
      $entries["xl/worksheets/$worksheetName"] = $worksheets[$worksheetName]
    }

    foreach ($entryPath in $entries.Keys) {
      $entry = $archive.CreateEntry($entryPath, [System.IO.Compression.CompressionLevel]::Optimal)
      $writer = [System.IO.StreamWriter]::new($entry.Open(), $utf8WithBom)
      try {
        $writer.Write($entries[$entryPath])
      }
      finally {
        $writer.Dispose()
      }
    }
  }
  finally {
    $archive.Dispose()
  }
}
finally {
  $fileStream.Dispose()
}
