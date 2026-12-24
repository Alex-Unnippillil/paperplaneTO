// Deploy an already verified build with the operator's existing Git credentials.
// A temporary index keeps branch changes away from the developer's worktree.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {output} from './pages.mjs';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const run=(args,opts={})=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','inherit'],...opts}).trim();
const gitDir=run(['rev-parse','--absolute-git-dir']);
const build=resolve(output),temp=mkdtempSync(join(tmpdir(),'paperplane-pages-'));
const stage=args=>run(args,{cwd:build,env:{...process.env,GIT_DIR:gitDir,GIT_WORK_TREE:build,GIT_INDEX_FILE:join(temp,'index')}});
try{
 stage(['read-tree','--empty']);
 stage(['add','--force','--','.']);
 const tree=stage(['write-tree']);
 console.log('Verified site tree',tree);
 if(!process.argv.includes('--dry-run')){
  const branch='refs/heads/gh-pages';
  const parent=run(['ls-remote','--heads','origin',branch]).split(/\s/)[0];
  if(!parent)throw Error('No origin/gh-pages branch. Check the remote and Pages configuration.');
  run(['fetch','--no-tags','--no-write-fetch-head','origin',parent]);
  if(run(['rev-parse',parent+'^{tree}'])===tree)console.log('Pages is already up to date.');
  else{
   const source=run(['rev-parse','--short','HEAD']);
   const commit=run(['commit-tree',tree,'-p',parent,'-m','Publish Paperplane TO from '+source]);
   // Ordinary fast-forward push. Concurrent changes cause a rejection.
   run(['push','origin',commit+':'+branch]);
   console.log('Published',commit,'to gh-pages. Check the Pages deployment run on GitHub.');
  }
 }
}finally{rmSync(temp,{recursive:true,force:true})}
