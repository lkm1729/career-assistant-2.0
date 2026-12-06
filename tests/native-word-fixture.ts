import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import type { ElectronApplication } from '@playwright/test';

/** Independently open the saved fixture in Word and convert it using SaveAs2. */
export async function saveNativePdf(docx: string, pdf: string) {
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
$doc = $null
try {
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $doc = $word.Documents.Open($env:CAREER_TEST_WORD_SOURCE, $false, $true, $false)
  $doc.SaveAs2($env:CAREER_TEST_WORD_DEST, 17)
} finally {
  $discard = 0
  try { if ($doc) {$doc.Close([ref]$discard)} } finally { $word.Quit([ref]$discard) }
}`;
  const shell = join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  await promisify(execFile)(
    shell,
    [
      '-NoProfile',
      '-NonInteractive',
      '-EncodedCommand',
      Buffer.from(script, 'utf16le').toString('base64'),
    ],
    {
      windowsHide: true,
      timeout: 60000,
      env: { ...process.env, CAREER_TEST_WORD_SOURCE: docx, CAREER_TEST_WORD_DEST: pdf },
    },
  );
}

export async function countWordConversions(app: ElectronApplication) {
  await app.evaluate(() => {
    const fs = process.getBuiltinModule('node:fs/promises') as typeof import('node:fs/promises');
    const original = fs.readFile;
    const state = { count: 0 };
    Object.assign(globalThis, { wordConversionTestState: state });
    fs.readFile = ((file: unknown, ...args: unknown[]) => {
      if (typeof file === 'string' && /[\\/]career-layout-[^\\/]+[\\/]layout\.pdf$/.test(file))
        state.count++;
      return Reflect.apply(original, fs, [file, ...args]);
    }) as typeof original;
  });
  return () => app.evaluate(() => Number(Reflect.get(globalThis, 'wordConversionTestState').count));
}
