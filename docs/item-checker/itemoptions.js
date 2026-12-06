(() => {
'use strict';
/** Cabal ItemOption codec. CommonJS / Node.js, no dependencies.
 * The caller MUST choose the encoding mode using item family metadata.
 * BigInt results preserve precision. Use .toString() for spreadsheet / JSON output.
 * Epic group order, third group layout, grade zero and disabled Epic semantics are provisional.
 * Unique bit 7 meaning is unknown; explicitly supply it when encoding.
 */
const ForceCode=Object.freeze({HP:1,MP:2,Attack:3,MagicAttack:4,Defense:5,AttackRate:6,DefenseRate:7,CriticalDMG:8,CriticalRate:9,MinDamage:10,MaxHPSteal:12,MaxMPSteal:13,MaxCriticalRate:25,SwordSkillAmp:30,MagicSkillAmp:32,HPAbsorb:34,MPAbsorb:35,Evasion:36,HPAutoHeal:37,MPAutoHeal:38,AdditionalDamage:39,SkillEXP:41,AlzDropAmount:43,DropRate:49,BoxDrop:51,Accuracy:79,Penetration:80,ResistCriticalRate:97,ResistCriticalDMG:98,ResistSkillAmp:112,AllAttackUP:113,AllSkillAmp:114});
// Observed bracelet codes only: NOT a global equipment dictionary.
const BraceletCode=Object.freeze({MaxHPSteal:1,MaxMPSteal:2,SwordSkillAmp:3,MagicSkillAmp:4,HPAbsorb:5,MPAbsorb:6,SkillEXP:7,AllAttackUP:9,AllSkillAmp:10,CriticalDMG:11,Accuracy:12,Penetration:15});
function integer(value,name='value',max=null){
    if(typeof value==='number'&&!Number.isSafeInteger(value)) throw new RangeError(`${name}: use BigInt or decimal string`);
    if(!['number','bigint','string'].includes(typeof value)||(typeof value==='string'&&!/^(?:[0-9]+|0x[0-9a-f]+)$/i.test(value))) throw new TypeError(`${name}: expected unsigned integer`);
    const n=BigInt(value); if(n<0n||(max!==null&&n>max)) throw new RangeError(`${name}: out of range`); return n;
}
function encodeStack(quantity=1){return integer(quantity,'quantity');}
function decodeStack(value){return {quantity:integer(value)};}
function encodeScroll(forceCode,quantity=1){return (integer(forceCode,'forceCode')<<7n)|integer(quantity,'quantity',127n);}
function decodeScroll(value){const n=integer(value);return {forceCode:n>>7n,quantity:Number(n&127n)};}
function encodeStoredValue(storedValue,quantity=1){return (integer(storedValue,'storedValue')<<16n)|integer(quantity,'quantity',65535n);}
function decodeStoredValue(value){const n=integer(value);return {storedValue:n>>16n,quantity:Number(n&65535n)};}
const EpicLimits=Object.freeze({MaxEpicMod:15,MaxEpicTier:7,MaxExtraSlots:3,MaxTotalPositions:4});
function encodeEpic({epicEnabled=true,epicTier,epicMod,epicGrade=epicTier ?? 1,epicCode=epicMod ?? 0,extraSlotCount,slotCount=extraSlotCount ?? 0,slots,groups,allowExperimental=false}={}){
    if(typeof epicEnabled!=='boolean') throw new TypeError('epicEnabled must be boolean');
    const capacity=integer(slotCount,'slotCount',3n);
    const grade=integer(epicGrade,'epicGrade',7n), code=integer(epicCode,'epicCode',15n);
    if(!allowExperimental && (!epicEnabled||grade===0n)) throw new Error('Disabled / grade-zero Epic encoding not verified; use allowExperimental');
    if(!epicEnabled&&(grade!==0n||code!==0n)) throw new Error('Disabled Epic requires zero grade and code');
    if(slots!==undefined&&groups!==undefined){
        const a=slots.filter(Boolean).map(Number).sort((a,b)=>a-b);
        const b=groups.flatMap(g=>Array(Number(g.count)).fill(Number(g.code))).sort((a,b)=>a-b);
        if(a.join()!==b.join()) throw new Error("Conflicting slots and groups");
    }
    if(groups===undefined){
        if(!Array.isArray(slots ?? [])) throw new TypeError('slots must be an array');
        if((slots ?? []).length>Number(capacity)) throw new Error('Slot list exceeds capacity');
        const map=new Map();
        for(const raw of slots??[]){const c=Number(integer(raw,'slot code',15n));if(c)map.set(c,(map.get(c)||0)+1);}
        groups=Array.from(map,([code,count])=>({code,count}));
        // Known example stores the largest repetition group first.
        // Tie ordering is unverified; preserve input order for ties.
        groups.sort((a,b)=>b.count-a.count);
    }
    if(groups.length>3) throw new RangeError('Maximum three groups');
    if(groups.length===3&&!allowExperimental) throw new Error('Third distinct group is provisional; use allowExperimental');
    let result=(capacity<<28n)|(epicEnabled?128n:0n)|(grade<<4n)|code;
    let total=0;const seen=new Set();
    groups.forEach((g,i)=>{
        const c=integer(g.code,'group code',15n), count=integer(g.count,'group count',3n);
        if(!c||!count||seen.has(c)) throw new Error('Invalid or duplicate slot group');
        seen.add(c);total+=Number(count);
        // Experimental third group stores only its code; capacity occupies the high nibble.
        result|=(i===2?c:((count<<4n)|c))<<BigInt(8*(i+1));
    });
    if(total>Number(capacity))throw new Error('Filled slots exceed capacity');
    return result;
}
function decodeEpic(value){
    const n=integer(value,'ItemOption',0xFFFFFFFFn);
    const slotCount=Number(n>>28n),groups=[],warnings=[];
    for(let i=0;i<3;i++){
        // Last group shares a byte with slot capacity, so only low nibble is available there.
        // Three distinct groups can infer count 1 from capacity, but this is unverified.
        const raw=Number((n>>BigInt(8*(i+1)))&(i===2?15n:255n));
        if(!raw)continue;
        groups.push({code:raw&15,count:i===2?1:raw>>4});
        if(i===2)warnings.push('Third group count inferred, not verified');
    }
    const filled=groups.reduce((a,g)=>a+g.count,0);
    if(slotCount>3||filled>slotCount||groups.some(g=>!g.code||!g.count))warnings.push('Unexpected slot layout; verify using original tool');
    if(new Set(groups.map(g=>g.code)).size!==groups.length)warnings.push('Repeated group codes');
    const epicEnabled=Boolean(n&128n),epicGrade=Number((n>>4n)&7n),epicCode=Number(n&15n);
    if(!epicEnabled||!epicGrade)warnings.push('Disabled or grade-zero Epic semantics unverified');
    return {epicEnabled,epicTier:epicGrade,epicMod:epicCode,extraSlotCount:slotCount,totalPositions:slotCount+1,groups,slots:groups.flatMap(g=>Array(g.count).fill(g.code)),emptySlots:slotCount-filled,warnings};
}
function encodeUnique(slots=[]){
    if(!Array.isArray(slots)||slots.length>4)throw new RangeError('Expected up to four unique options');
    return slots.reduce((n,s,i)=>{
        const {grade=0,code=0,flag=false}=s;
        if(typeof flag!=='boolean')throw new TypeError('Unique flag must be boolean');
        const b=(integer(grade,'grade',7n)<<4n)|integer(code,'code',15n)|(flag?128n:0n);
        return n|(b<<BigInt(i*8));
    },0n);
}
function decodeUnique(value){const n=integer(value,'ItemOption',0xFFFFFFFFn);return Array.from({length:4},(_,i)=>{const b=Number((n>>BigInt(i*8))&255n);return {grade:(b>>4)&7,code:b&15,flag:Boolean(b&128)};});}
function encodeItemOption(mode,config={}){
    switch(mode){case 'none':return 0n;case 'raw':return integer(config.value);case 'stack':return encodeStack(config.quantity);case 'scroll':return encodeScroll(config.forceCode,config.quantity);case 'stored':return encodeStoredValue(config.storedValue,config.quantity);case 'epic':return encodeEpic(config);case 'unique':return encodeUnique(config.slots);default:throw new Error(`Unknown mode: ${mode}`);}
}
function decodeItemOption(mode,value){
    switch(mode){case 'none':if(integer(value)!==0n)throw new Error('Expected zero');return {};case 'raw':return {value:integer(value)};case 'stack':return decodeStack(value);case 'scroll':return decodeScroll(value);case 'stored':return decodeStoredValue(value);case 'epic':return decodeEpic(value);case 'unique':return {slots:decodeUnique(value)};default:throw new Error(`Unknown mode: ${mode}`);}
}
function selfTest(){
    const assert=require('node:assert/strict');
    const cases=[['stack',{quantity:70},70n],['scroll',{forceCode:80,quantity:1},10241n],['scroll',{forceCode:32,quantity:1},4097n],['scroll',{forceCode:30,quantity:1},3841n],['scroll',{forceCode:25,quantity:1},3201n],['scroll',{forceCode:8,quantity:1},1025n],['stored',{storedValue:50,quantity:1},3276801n],['stored',{storedValue:150000,quantity:1},9830400001n]];
    for(let cap=0;cap<=3;cap++)cases.push(['epic',{epicGrade:1,epicCode:1,slotCount:cap},145n+(BigInt(cap)<<28n)]);
    for(const [grade,code,expected] of [[1,9,805321625],[2,9,805321641],[7,9,805321721],[2,10,805321642],[2,11,805321643],[3,2,805321650],[3,7,805321655],[3,3,805321651],[3,12,805321660],[3,10,805321658],[4,6,805321670],[4,7,805321671]])cases.push(['epic',{epicGrade:grade,epicCode:code,slotCount:3,slots:[11,11,11]},BigInt(expected)]);
    cases.push(['epic',{epicGrade:2,epicCode:9,slotCount:3,slots:[11,9,11]},806955945n]);
    cases.push(['epic',{epicGrade:7,epicCode:1,slotCount:2,groups:[{code:14,count:1},{code:3,count:1}]},538124017n]);
    cases.push(['epic',{epicTier:1,epicMod:0,extraSlotCount:0},144n],['epic',{epicTier:7,epicMod:10,extraSlotCount:3,slots:[11,11,11]},805321722n]);
    const unique=[{grade:7,code:11,flag:true},{grade:7,code:11,flag:true},{grade:7,code:11,flag:true}];
    cases.push(['unique',{slots:unique},16514043n],['unique',{slots:[...unique,{grade:1,code:11}]},469498875n]);
    for(const [mode,config,expected] of cases){assert.equal(encodeItemOption(mode,config),expected);const d=decodeItemOption(mode,expected);if(mode==='epic')delete d.slots;assert.equal(encodeItemOption(mode,d),expected);}
    console.log(`ItemOption: ${cases.length} sample round trips passed.`);
}
const codec={EpicLimits,ForceCode,BraceletCode,encodeStack,decodeStack,encodeScroll,decodeScroll,encodeStoredValue,decodeStoredValue,encodeEpic,decodeEpic,encodeUnique,decodeUnique,encodeItemOption,decodeItemOption,selfTest};
if (typeof module === "object" && module.exports) {
    module.exports = codec;
    if (require.main === module) selfTest();
} else {
    globalThis.cabalItemOption = codec;
}
})();
