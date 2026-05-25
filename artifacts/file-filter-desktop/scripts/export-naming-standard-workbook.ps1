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

function Escape-FormulaString {
  param([string]$Value)

  return (Escape-XmlText ($Value -replace '"', '""'))
}

function New-InlineStringCell {
  param(
    [string]$Reference,
    [string]$Value,
    [int]$Style = 0
  )

  $styleAttribute = if ($Style -gt 0) { " s=`"$Style`"" } else { "" }
  $escaped = Escape-XmlText $Value
  return "<c r=`"$Reference`"$styleAttribute t=`"inlineStr`"><is><t xml:space=`"preserve`">$escaped</t></is></c>"
}

function New-FormulaCell {
  param(
    [string]$Reference,
    [string]$Formula,
    [string]$Value,
    [int]$Style = 0
  )

  $styleAttribute = if ($Style -gt 0) { " s=`"$Style`"" } else { "" }
  return "<c r=`"$Reference`"$styleAttribute><f>$Formula</f><v>$(Escape-XmlText $Value)</v></c>"
}

function Get-ObjectEntries {
  param([object]$Value)

  if ($null -eq $Value) {
    return @()
  }

  return $Value.PSObject.Properties | Sort-Object Name
}

function Get-EditableLabel {
  param([object]$Entry)

  if ($null -eq $Entry) {
    return ""
  }

  if ($Entry -is [string]) {
    return $Entry
  }

  return [string]$Entry.label
}

function Get-EditableActive {
  param([object]$Entry)

  if ($null -eq $Entry) {
    return $false
  }

  if ($Entry -is [string]) {
    return $true
  }

  return $Entry.active -ne $false
}

function Format-CodeLabel {
  param(
    [string]$Code,
    [string]$Label
  )

  $cleanCode = [string]$Code
  $cleanLabel = [string]$Label

  if ($cleanLabel -match "^\s*$([regex]::Escape($cleanCode))\s+-\s+") {
    return $cleanLabel
  }

  return "$cleanCode - $cleanLabel"
}

function New-Row {
  param(
    [int]$Index,
    [string[]]$Cells
  )

  return "<row r=`"$Index`">$($Cells -join '')</row>"
}

$data = Get-Content -Raw -Encoding UTF8 $DataPath | ConvertFrom-Json
$standard = $data.standard
$values = $standard.values
$changeLog = @($data.changeLog)
$versionLabel = [string]$standard.versionLabel
$exportDate = (Get-Date).ToString("yyyy-MM-dd")
$polishL = [string][char]0x0142
$polishS = [string][char]0x015B
$polishC = [string][char]0x0107
$polishZDot = [string][char]0x017C
$polishODash = [string][char]0x00F3
$branchHeader = "Bran$polishZDot" + "a"
$lengthHeader = "D$polishL" + "ugo$polishS$polishC"
$branchSegment = "BRAN$polishZDot" + "A"
$branchLetterLabel = "Litera bran$polishZDot" + "y"
$detailsSheetName = "Szczeg$polishODash$polishL" + "y"

$headers = @(
  "Numer projektu",
  "Faza",
  $branchHeader,
  "Typ",
  "Poziom",
  "Nr rysunku",
  "Rewizja",
  "Status",
  $lengthHeader
)

$exampleSegments = @("24091", "PB", "AR", "PZT", "P1", "A01", "R00", "S0")
$exampleName = "$($exampleSegments -join '-').pdf"

$namingRows = [System.Collections.Generic.List[string]]::new()
$namingRows.Add((New-Row 1 @(
  (New-InlineStringCell "A1" "Wersja standardu nazewnictwa:" 2),
  (New-InlineStringCell "C1" $versionLabel 3)
)))
$namingRows.Add((New-Row 2 @(
  (New-InlineStringCell "A2" "Data wprowadzenia wersji:" 2),
  (New-InlineStringCell "C2" $exportDate 3)
)))
$namingRows.Add((New-Row 5 @(
  (New-InlineStringCell "A5" $exampleName 4),
  (New-InlineStringCell "I5" ([string]$exampleName.Length) 4)
)))

$headerCells = [System.Collections.Generic.List[string]]::new()
for ($index = 0; $index -lt $headers.Count; $index += 1) {
  $column = [char]([int][char]'A' + $index)
  $headerCells.Add((New-InlineStringCell "$column`6" $headers[$index] 1))
}
$namingRows.Add((New-Row 6 $headerCells.ToArray()))

$exampleCells = [System.Collections.Generic.List[string]]::new()
for ($index = 0; $index -lt $exampleSegments.Count; $index += 1) {
  $column = [char]([int][char]'A' + $index)
  $exampleCells.Add((New-InlineStringCell "$column`7" $exampleSegments[$index] 0))
}
$exampleCells.Add((New-InlineStringCell "I7" ([string]$exampleName.Length) 0))
$namingRows.Add((New-Row 7 $exampleCells.ToArray()))

$segmentCells = [System.Collections.Generic.List[string]]::new()
foreach ($segment in @("Projekt", "FAZA", $branchSegment, "TYP", "POZIOM", "NR", "REWIZJA", "STATUS", "SUMA")) {
  $column = [char]([int][char]'A' + $segmentCells.Count)
  $segmentCells.Add((New-InlineStringCell "$column`8" $segment 5))
}
$namingRows.Add((New-Row 8 $segmentCells.ToArray()))

$sectionColumns = [ordered]@{
  B = Get-ObjectEntries $values.phases
  C = Get-ObjectEntries $values.disciplines
  D = Get-ObjectEntries $values.documentTypes
  E = Get-ObjectEntries $values.levels
  F = @(@{ Name = "X"; Value = $branchLetterLabel })
  G = (1..20 | ForEach-Object { @{ Name = $_.ToString("00"); Value = "Numer arkusza $($_.ToString("00"))" } })
  H = Get-ObjectEntries $values.revisions
  I = Get-ObjectEntries $values.statuses
}

$maxRows = 0
foreach ($entries in $sectionColumns.Values) {
  $count = @($entries).Count
  if ($count -gt $maxRows) {
    $maxRows = $count
  }
}

for ($rowOffset = 0; $rowOffset -lt $maxRows; $rowOffset += 1) {
  $rowIndex = 10 + $rowOffset
  $cells = [System.Collections.Generic.List[string]]::new()

  foreach ($column in $sectionColumns.Keys) {
    $entry = @($sectionColumns[$column])[$rowOffset]
    if ($null -eq $entry) {
      continue
    }

    $code = [string]$entry.Name
    $label = if ($column -eq "H") { [string]$entry.Value } else { Get-EditableLabel $entry.Value }
    $active = if ($column -in @("B", "C", "D", "E", "I")) { Get-EditableActive $entry.Value } else { $true }
    $style = if ($active) { 0 } else { 6 }
    $cells.Add((New-InlineStringCell "$column$rowIndex" (Format-CodeLabel $code $label) $style))
  }

  $namingRows.Add((New-Row $rowIndex $cells.ToArray()))
}

$namingDimension = "A1:I$([Math]::Max(10 + $maxRows, 10))"

$detailsRows = [System.Collections.Generic.List[string]]::new()
$detailsAnchors = @{}
$detailsRowIndex = 1
foreach ($entry in $changeLog) {
  if ($null -eq $entry) {
    continue
  }

  $anchorRow = $detailsRowIndex
  $detailsAnchors[[string]$entry.id] = $anchorRow
  $detailsRows.Add((New-Row $detailsRowIndex @(
    (New-InlineStringCell "A$detailsRowIndex" "$($entry.versionLabel) / $($entry.at)" 4)
  )))
  $detailsRowIndex += 1
  $detailsRows.Add((New-Row $detailsRowIndex @(
    (New-InlineStringCell "A$detailsRowIndex" ([string]$entry.summary) 2)
  )))
  $detailsRowIndex += 1

  foreach ($detail in @($entry.details)) {
    $detailsRows.Add((New-Row $detailsRowIndex @(
      (New-InlineStringCell "A$detailsRowIndex" ([string]$detail) 0)
    )))
    $detailsRowIndex += 1
  }

  $detailsRowIndex += 1
}

if ($detailsRows.Count -eq 0) {
  $detailsRows.Add((New-Row 1 @((New-InlineStringCell "A1" "Brak zapisanych zmian." 0))))
}

$logRows = [System.Collections.Generic.List[string]]::new()
$logRows.Add((New-Row 1 @(
  (New-InlineStringCell "A1" "Wersja" 1),
  (New-InlineStringCell "B1" "Data" 1),
  (New-InlineStringCell "C1" "Log zmian" 1)
)))

$logRowIndex = 2
foreach ($entry in $changeLog) {
  if ($null -eq $entry) {
    continue
  }

  $summary = [string]$entry.summary
  $anchor = $detailsAnchors[[string]$entry.id]
  $formula = "HYPERLINK(""#'$detailsSheetName'!A$anchor"",""$(Escape-FormulaString $summary)"")"
  $logRows.Add((New-Row $logRowIndex @(
    (New-InlineStringCell "A$logRowIndex" ([string]$entry.versionLabel) 0),
    (New-InlineStringCell "B$logRowIndex" ([string]$entry.at) 0),
    (New-FormulaCell "C$logRowIndex" $formula $summary 7)
  )))
  $logRowIndex += 1
}

if ($changeLog.Count -eq 0) {
  $logRows.Add((New-Row 2 @((New-InlineStringCell "A2" "Brak zapisanych zmian." 0))))
}

$stylesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF1F2933"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF1F2933"/><name val="Calibri"/></font>
    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2F4A60"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAF0F5"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF3F6F8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"><color rgb="FFDCE3EA"/></left><right style="thin"><color rgb="FFDCE3EA"/></right><top style="thin"><color rgb="FFDCE3EA"/></top><bottom style="thin"><color rgb="FFDCE3EA"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1"/>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>
"@

function New-WorksheetXml {
  param(
    [string]$Dimension,
    [string[]]$Rows,
    [string]$ColumnsXml = ""
  )

  return @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="$Dimension"/>
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="18"/>
  $ColumnsXml
  <sheetData>
    $($Rows -join "`n    ")
  </sheetData>
</worksheet>
"@
}

$namingColumnsXml = @"
<cols>
    <col min="1" max="1" width="20" customWidth="1"/>
    <col min="2" max="9" width="24" customWidth="1"/>
  </cols>
"@

$logColumnsXml = @"
<cols>
    <col min="1" max="1" width="16" customWidth="1"/>
    <col min="2" max="2" width="24" customWidth="1"/>
    <col min="3" max="3" width="88" customWidth="1"/>
  </cols>
"@

$detailsColumnsXml = @"
<cols>
    <col min="1" max="1" width="120" customWidth="1"/>
  </cols>
"@

$worksheet1Xml = New-WorksheetXml $namingDimension $namingRows.ToArray() $namingColumnsXml
$worksheet2Xml = New-WorksheetXml "A1:C$([Math]::Max($logRowIndex, 2))" $logRows.ToArray() $logColumnsXml
$worksheet3Xml = New-WorksheetXml "A1:A$([Math]::Max($detailsRowIndex, 1))" $detailsRows.ToArray() $detailsColumnsXml

$contentTypesXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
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
    <sheet name="Nazewnictwo" sheetId="1" r:id="rId1"/>
    <sheet name="Log zmian" sheetId="2" r:id="rId2"/>
    <sheet name="$detailsSheetName" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>
"@

$workbookRelsXml = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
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
      "xl/styles.xml" = $stylesXml
      "xl/worksheets/sheet1.xml" = $worksheet1Xml
      "xl/worksheets/sheet2.xml" = $worksheet2Xml
      "xl/worksheets/sheet3.xml" = $worksheet3Xml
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
