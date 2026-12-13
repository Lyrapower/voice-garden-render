import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, linkSync, symlinkSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render } from '../src/render.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'vgr-files-'));
const input = join(tmp, 'tone.wav'), output = join(tmp, 'previous.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=200:duration=0.5', input]);
const base = {input,output, width:128,height:72,particles:5000, fps:10, software:true};

describe('local files and shutdown', {timeout: 60000}, () => {
  it('does not overwrite input through a hard-linked hash file', () => {
    const hash = join(tmp, 'same.json');
    const copy = join(tmp,'copy.wav');
    writeFileSync(copy,readFileSync(input));
    linkSync(copy, hash);
    const before = readFileSync(input);
    const res = spawnSync(process.execPath, ['bin/cli.mjs', copy, '-o', output, '--hash-frames', hash,
      '--size','128x72','--particles','5000','--fps','10','--software'], {encoding:'utf8',timeout:30000});
    expect(res.status).not.toBe(0);
    expect(res.stderr).toMatch(/distinct/);
    expect(readFileSync(copy)).toEqual(before);
  });
  it('rejects aliases between the output and frame hashes before rendering', async ()=>{
    await expect(render({...base,hashFrames:output})).rejects.toThrow(/distinct/);
  });
  it('rejects a dangling hash link that would point to the newly published video', async ()=>{
    const video = join(tmp, 'fresh.mp4');
    const hash = join(tmp, 'dangling.json');
    symlinkSync(video, hash);
    await expect(render({...base,output:video,hashFrames:hash})).rejects.toThrow(/regular/);
  });
  it('preserves a previous result when a render fails part way through', async ()=>{
    writeFileSync(output, 'previous');
    await expect(render({...base, onProgress:({frame})=>{if(frame===3) throw Error('interrupted')}}))
      .rejects.toThrow('interrupted');
    expect(readFileSync(output).toString()).toEqual('previous');
    expect(readdirSync(tmp).filter(f=>f.startsWith('.vgr-'))).toEqual([]);
  });
});
