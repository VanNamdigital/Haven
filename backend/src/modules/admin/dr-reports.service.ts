import { Injectable } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import path from 'node:path';

type DrReportSummary = {
  name: string;
  path: string;
  updatedAt: string;
  sizeBytes: number;
  content?: unknown;
};

@Injectable()
export class DrReportsService {
  private readonly reportsDir = process.env.DR_REPORTS_DIR ?? path.resolve(process.cwd(), '..', 'output', 'dr-reports');

  async listReports(): Promise<{ reportsDir: string; items: DrReportSummary[] }> {
    try {
      const entries = await fs.readdir(this.reportsDir, { withFileTypes: true });
      const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json')).slice(0, 100);
      const items = await Promise.all(files.map(async (file) => {
        const fullPath = path.join(this.reportsDir, file.name);
        const stat = await fs.stat(fullPath);
        let content: unknown;
        try {
          if (stat.size <= 1024 * 1024) content = JSON.parse(await fs.readFile(fullPath, 'utf8'), (key, value) => /password|secret|token|authorization|cookie|credential/i.test(key) ? '[REDACTED]' : value);
        } catch {
          content = undefined;
        }

        return {
          name: file.name,
          path: fullPath,
          updatedAt: stat.mtime.toISOString(),
          sizeBytes: stat.size,
          content,
        };
      }));

      return {
        reportsDir: this.reportsDir,
        items: items.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
      };
    } catch {
      return { reportsDir: this.reportsDir, items: [] };
    }
  }
}
