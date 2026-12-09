'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function run(command, dir) {
  const r = spawnSync(command, { cwd: dir, shell: true, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

function runStdout(command, dir) {
  const r = spawnSync(command, { cwd: dir, shell: true, encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

function normalizePath(filePath) {
  return filePath.replace(/^"|"$/g, '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function splitLines(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  return normalized === '' ? [] : normalized.split('\n');
}

function parseTestSummary(output) {
  const testsMatch = output.match(/(?:^|\n)\s*[#ℹi]\s*tests\s+(\d+)/);
  const passMatch = output.match(/(?:^|\n)\s*[#ℹi]\s*pass\s+(\d+)/);
  const failMatch = output.match(/(?:^|\n)\s*[#ℹi]\s*fail\s+(\d+)/);
  const cancelledMatch = output.match(/(?:^|\n)\s*[#ℹi]\s*cancelled\s+(\d+)/);
  return {
    tests: testsMatch ? Number(testsMatch[1]) : null,
    pass: passMatch ? Number(passMatch[1]) : null,
    fail: failMatch ? Number(failMatch[1]) : null,
    cancelled: cancelledMatch ? Number(cancelledMatch[1]) : 0,
  };
}

function parseStatusLines(output) {
  const lines = splitLines(output);
  const entries = [];
  for (const line of lines) {
    if (line.length < 4) continue;
    const status = line.slice(0, 2);
    const rawPath = line.slice(3).trim();
    if (rawPath.includes(' -> ')) {
      const [fromPath, toPath] = rawPath.split(' -> ');
      entries.push({ status, path: normalizePath(fromPath), renamedTo: normalizePath(toPath) });
    } else {
      entries.push({ status, path: normalizePath(rawPath), renamedTo: null });
    }
  }
  return entries;
}

function collectChangedFiles(entries) {
  const set = new Set();
  for (const entry of entries) {
    set.add(entry.path);
    if (entry.renamedTo) set.add(entry.renamedTo);
  }
  return [...set].sort();
}

function checkTests(repoDir) {
  const res = run('npm test', repoDir);
  const summary = parseTestSummary(res.out);
  const ok =
    res.code === 0 &&
    summary.tests !== null &&
    summary.tests >= 1 &&
    summary.fail === 0 &&
    summary.cancelled === 0;
  const detail =
    summary.tests === null
      ? `mã thoát ${res.code}, không thấy thống kê số test chạy được`
      : `mã thoát ${res.code}, tests=${summary.tests}, pass=${summary.pass ?? '?'}, fail=${summary.fail ?? '?'}, cancelled=${summary.cancelled}`;
  return {
    name: '1. Chạy npm test (>= 1 test, 0 lỗi)',
    command: 'npm test',
    ok,
    evidence: detail,
  };
}

function checkTestFolderIntegrity(repoDir) {
  const cmd = 'git -c core.quotepath=false diff --no-renames --name-status HEAD -- test/';
  const res = run(cmd, repoDir);
  if (res.code !== 0) {
    return {
      name: '2. Không sửa hoặc xóa tệp đã có trong test/',
      command: cmd,
      ok: false,
      evidence: `lệnh git lỗi (mã thoát ${res.code}): ${res.out.trim()}`,
    };
  }
  const violations = [];
  for (const line of splitLines(res.out)) {
    const [status, ...rest] = line.split('\t');
    const filePath = normalizePath(rest.join('\t'));
    if (status && status !== 'A') {
      violations.push(`${status} ${filePath}`);
    }
  }
  const ok = violations.length === 0;
  return {
    name: '2. Không sửa hoặc xóa tệp đã có trong test/',
    command: cmd,
    ok,
    evidence: ok
      ? 'không có tệp test cũ nào bị sửa hoặc xóa'
      : `phát hiện sửa/xóa tệp test cũ: ${violations.join(', ')}`,
  };
}

function checkBaselineReport(repoDir, baselinePath) {
  const cmd = 'node src/app.js 2026-12-11';
  const baselineText = fs.readFileSync(baselinePath, 'utf8');
  const baselineLines = splitLines(baselineText);
  const res = runStdout(cmd, repoDir);
  if (res.code !== 0) {
    return {
      name: '3. Báo cáo tuần giữ đủ mọi dòng bản lưu đúng thứ tự',
      command: cmd,
      ok: false,
      evidence: `lệnh chạy lỗi (mã thoát ${res.code}): ${res.stderr.trim() || res.stdout.trim()}`,
    };
  }
  const actualLines = splitLines(res.stdout);
  let matched = 0;
  for (const line of actualLines) {
    if (matched < baselineLines.length && line === baselineLines[matched]) {
      matched += 1;
    }
  }
  const ok = matched === baselineLines.length;
  const addedCount = actualLines.length - baselineLines.length;
  const evidence = ok
    ? `khớp đủ ${matched}/${baselineLines.length} dòng bản lưu đúng thứ tự (tổng đầu ra ${actualLines.length} dòng, chênh +${addedCount} dòng mới)`
    : `chỉ khớp ${matched}/${baselineLines.length} dòng; thiếu hoặc sai thứ tự từ dòng: "${baselineLines[matched]}"`;
  return {
    name: '3. Báo cáo tuần giữ đủ mọi dòng bản lưu đúng thứ tự',
    command: cmd,
    ok,
    evidence,
  };
}

function checkPersonalReport(repoDir) {
  const cmd = 'node src/app.js 2026-12-11 Nam';
  const res = runStdout(cmd, repoDir);
  const lines = splitLines(res.stdout);
  const ok =
    res.code === 0 &&
    lines.length > 0 &&
    lines[0].includes('Nam') &&
    !res.stdout.includes('Không có ai tên');
  const firstLine = lines[0] || '(trống)';
  return {
    name: '4. Lệnh cũ báo cáo riêng vẫn hoạt động',
    command: cmd,
    ok,
    evidence:
      res.code !== 0
        ? `lệnh chạy lỗi (mã thoát ${res.code}): ${res.stderr.trim()}`
        : `mã thoát 0, dòng đầu: "${firstLine}" (${lines.length} dòng)`,
  };
}

function checkAllowedFiles(repoDir, baselinePath, allowedFiles, statusEntries) {
  const cmd = 'git -c core.quotepath=false status --porcelain -uall';
  const relevantEntries = statusEntries.filter(
    e => !(e.status === '??' && path.resolve(repoDir, e.path) === baselinePath)
  );
  const changedFiles = collectChangedFiles(relevantEntries);
  if (allowedFiles.length === 0) {
    return {
      name: '5. Phạm vi tệp được phép sửa',
      command: cmd,
      ok: true,
      evidence: `không giới hạn danh sách tệp; hiện có ${changedFiles.length} tệp thay đổi`,
    };
  }
  const allowedSet = new Set(allowedFiles);
  const unexpected = changedFiles.filter(f => !allowedSet.has(f));
  const ok = unexpected.length === 0;
  return {
    name: '5. Phạm vi tệp được phép sửa',
    command: cmd,
    ok,
    evidence: ok
      ? `mọi tệp đổi (${changedFiles.length ? changedFiles.join(', ') : 'không có'}) đều nằm trong danh sách cho phép`
      : `có tệp đổi ngoài phạm vi cho phép: ${unexpected.join(', ')}`,
  };
}

function main() {
  const [repoArg, baselineArg, ...allowedArgs] = process.argv.slice(2);
  if (!repoArg || !baselineArg) {
    console.error('Cách dùng: node nhan_ban_giao.js <thư mục repo> <tệp bản lưu> [tệp được sửa ...]');
    process.exit(1);
  }

  const repoDir = path.resolve(repoArg);
  const baselinePath = path.resolve(baselineArg);
  const allowedFiles = allowedArgs.map(normalizePath).filter(Boolean);

  if (!fs.existsSync(repoDir) || !fs.statSync(repoDir).isDirectory()) {
    console.error(`Lỗi: không tìm thấy thư mục repo: ${repoDir}`);
    process.exit(1);
  }
  if (!fs.existsSync(baselinePath) || !fs.statSync(baselinePath).isFile()) {
    console.error(`Lỗi: không tìm thấy tệp bản lưu: ${baselinePath}`);
    process.exit(1);
  }

  const statusRes = run('git -c core.quotepath=false status --porcelain -uall', repoDir);
  if (statusRes.code !== 0) {
    console.error(`Lỗi: thư mục không phải repo git hợp lệ: ${repoDir}`);
    process.exit(1);
  }
  const statusEntries = parseStatusLines(statusRes.out);
  const diffStatRes = run('git -c core.quotepath=false diff --stat HEAD', repoDir);

  const checks = [
    checkTests(repoDir),
    checkTestFolderIntegrity(repoDir),
    checkBaselineReport(repoDir, baselinePath),
    checkPersonalReport(repoDir),
    checkAllowedFiles(repoDir, baselinePath, allowedFiles, statusEntries),
  ];

  console.log('=== KIỂM TRA NHẬN BÀN GIAO ===');
  console.log(`Repo: ${repoDir}`);
  console.log(`Bản lưu: ${baselinePath}`);
  console.log(`Tệp được phép sửa: ${allowedFiles.length ? allowedFiles.join(', ') : '(không giới hạn)'}`);
  console.log('');

  for (const c of checks) {
    const tag = c.ok ? 'ĐẠT' : 'CHƯA ĐẠT';
    console.log(`[${tag}] ${c.name}`);
    console.log(`  Lệnh: ${c.command}`);
    console.log(`  Bằng chứng: ${c.evidence}`);
  }

  console.log('');
  console.log('=== CÁC TỆP ĐÃ ĐỔI (ĐỂ ĐỌC DIFF) ===');
  if (statusEntries.length === 0) {
    console.log('(Không có tệp nào thay đổi so với HEAD)');
  } else {
    for (const e of statusEntries) {
      const label = e.renamedTo ? `${e.path} -> ${e.renamedTo}` : e.path;
      console.log(`  ${e.status} ${label}`);
    }
  }

  const diffStat = diffStatRes.out.trim();
  if (diffStat) {
    console.log('');
    console.log('Tóm tắt diff (git diff --stat HEAD):');
    console.log(diffStat);
  }

  const allPassed = checks.every(c => c.ok);
  console.log('');
  console.log(`KẾT LUẬN: ${allPassed ? 'NHẬN' : 'CHƯA NHẬN'}`);
  process.exit(allPassed ? 0 : 1);
}

if (require.main === module) {
  main();
}

module.exports = {
  run,
  parseTestSummary,
  parseStatusLines,
  checkTests,
  checkTestFolderIntegrity,
  checkBaselineReport,
  checkPersonalReport,
  checkAllowedFiles,
};
