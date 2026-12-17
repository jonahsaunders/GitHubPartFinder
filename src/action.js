import {run} from './cli.js';

run([],true).catch(error=>{
  console.error('PartFinder: '+error.message.replace(/[\r\n]/g,' '));
  process.exitCode=2;
});
