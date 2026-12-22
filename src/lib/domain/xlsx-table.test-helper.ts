// Test helper: the rows of tests/fixtures/contacts.csv as an .xlsx file, written the way Excel
// and Google Sheets do and this app does not. Empty cells are missing, the ZIP codes are
// numbers with a format, the text is stored in every way the format allows, and the first sheet
// is not sheet1.xml. All names and addresses are fake. Not used by the app.

import { strToU8, zipSync } from 'fflate';

const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const PARTS = {
	'xl/workbook.xml': `<workbook ${MAIN} xmlns:r="${OFFICE}"><sheets>
		<sheet name="Addresses" sheetId="7" r:id="rId9"/><sheet name="Old" sheetId="1" r:id="rId1"/></sheets></workbook>`,
	'xl/_rels/workbook.xml.rels': `<Relationships>
		<Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/>
		<Relationship Id="rId9" Type="${OFFICE}/worksheet" Target="/xl/worksheets/sheet2.xml"/>
		<Relationship Id="rId3" Type="${OFFICE}/styles" Target="styles.xml"/>
		<Relationship Id="rId4" Type="${OFFICE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
	'xl/styles.xml': `<styleSheet ${MAIN}><numFmts count="2"><numFmt numFmtId="164" formatCode="00000"/>
		<numFmt numFmtId="165" formatCode="00000\\-0000"/></numFmts>
		<cellStyleXfs count="1"><xf numFmtId="165"/></cellStyleXfs>
		<cellXfs count="3"><xf numFmtId="0" fontId="0"/><xf numFmtId="164" fontId="0"><alignment/></xf><xf numFmtId="165"/></cellXfs></styleSheet>`,
	'xl/sharedStrings.xml': `<sst ${MAIN}><si><t>Subscriber Number</t></si><si><t xml:space="preserve">Name </t></si>
		<si><t>Address Line 1</t></si><si><t>Address Line 2</t></si><si><t>City</t></si><si><t>State</t></si><si><t>Zip Code</t></si>
		<si/><si><r><rPr><b/></rPr><t>Alex </t></r><r><t>Sample</t></r><rPh sb="0" eb="1"><t>reading aid</t></rPh></si>
		<si><t>Fictional &amp; Sons&#x2019;</t></si></sst>`,
	'xl/worksheets/sheet1.xml': `<worksheet ${MAIN}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`,
	'xl/worksheets/sheet2.xml': `<worksheet ${MAIN}><cols><col min="1" max="1"/></cols><sheetData>
		<row r="1" spans="1:9"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c><c r="G1" t="s"><v>6</v></c></row>
		<row r="2"><c r="A2"><v>1001.0</v></c><c r="B2" t="s"><v>8</v></c><c r="C2" t="inlineStr"><is><t>1 Example Street</t></is></c><c r="D2" s="1"/><c r="E2" t="str"><f>"Fake"&amp;"town"</f><v>Faketown</v></c><c r="F2" t="str"><v>CA</v></c><c r="G2" s="1"><v>90000</v></c></row>
		<row r="3"><c r="A3"><v>1002</v></c><c r="B3" t="str"><v>Devon Sample</v></c><c r="C3" t="str"><v>2 Example Street, Suite 5</v></c><c r="D3" t="str"><v>Back door</v></c><c r="E3" t="str"><v>Faketown</v></c><c r="F3" t="str"><v>OR</v></c><c r="G3" s="1"><v>1</v></c><c r="I3" t="str"><v>first row</v></c></row>
		<row r="4"/>
		<row r="5"><c r="A5"><v>1003</v></c><c r="B5" t="str"><v>Peña Fictional</v></c><c r="C5" t="str"><v>3 Example Street_x000D_
Unit 4</v></c><c r="E5" t="e"><v>#N/A</v></c><c r="G5" s="2"><v>123456</v></c></row>
		<row r="6"><c r="A6"><v>1003</v></c><c r="B6" t="s"><v>9</v></c><c r="C6" t="str"><v>33 Example Street</v></c></row>
		<row r="7"><c r="A7"><v>1004</v></c><c r="B7" t="str"><v>Taylor Fictional</v></c><c r="E7" t="str"><v>Faketown</v></c></row>
		<row r="8"><c r="A8"><v>9999</v></c><c r="B8" t="str"><v>Nobody Example</v></c><c r="C8" t="str"><v>9 Example Street</v></c></row>
		</sheetData></worksheet>`
};

/** `change` edits every part, for a file from another program. */
export function spreadsheetFile(change = (xml: string) => xml): Uint8Array {
	return zipSync(
		Object.fromEntries(Object.entries(PARTS).map(([name, xml]) => [name, strToU8(change(xml))]))
	);
}
