(() => {
'use strict';
/** Cabal ItemKind codec. CommonJS / Node.js, no dependencies.
 * BigInt values must be converted to decimal strings before JSON serialization.
 * Normal/Chaos share an observed level field; interpretation is item-family dependent.
 * Bit 12 is Accounts Belonging; association with slot expansion is not fully resolved.
 */
const DurationIndex = Object.freeze({Permanent:0,Hour1:1,Hour2:2,Hour3:3,Hour4:4,Hour5:5,Hour6:6,Hour10:7,Hour12:8,Day1:9,Day3:10,Day5:11,Day7:12,Day10:13,Day14:14,Day15:15,Day20:16,Day30:17,Day45:18,Day60:19,Day90:20,Day100:21,Day120:22,Day180:23,Day270:24,Day365:25,Minute3:26,Minute30:27,Minute90:28,Minute10:29});
const Flags = Object.freeze({ AccountsBelonging: 1n<<12n, CharacterAttribution: 1n<<19n, Special: 1n<<24n });
const Fields = Object.freeze({ normal: {shift:13n, mask:31n}, extreme:{shift:32n,mask:15n}, divine:{shift:36n,mask:15n} });
const modifierMask = Object.values(Flags).reduce((a,b)=>a|b,0n) | Object.values(Fields).reduce((a,f)=>a|(f.mask<<f.shift),0n);
// Franky 888 Paid and Free use this pair for x2, with a separate award Amount.
const AmpMasterPotion = Object.freeze({ itemIndex: 33558270n, itemKind: 33562366n, itemOption: 642n, quantity: 2n });
function integer(value, name='value', max=null) {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new RangeError(`${name}: use BigInt or decimal string for large integers`);
    if (!['number','bigint','string'].includes(typeof value) || (typeof value==='string' && !/^(?:[0-9]+|0x[0-9a-f]+)$/i.test(value))) throw new TypeError(`${name}: expected unsigned integer`);
    const n=BigInt(value);
    if(n<0n || (max!==null && n>max)) throw new RangeError(`${name}: out of range`);
    return n;
}
function encodeItemKind(index, config={}) {
    let kind=integer(index,'ItemIndex');
    if(kind & modifierMask) throw new RangeError('ItemIndex overlaps known modifier bits; verify the base ID and item family');
    const levels = [config.upgradeLevel, config.normal, config.chaos].filter(v => v !== undefined);
    if (levels.some(v => integer(v) !== integer(levels[0]))) throw new Error("Conflicting shared upgrade levels");
    for(const [name,{shift,mask}] of Object.entries(Fields)) {
        const value=name==='normal' ? config.upgradeLevel ?? config.normal ?? config.chaos ?? 0 : config[name] ?? 0;
        kind |= integer(value,name,mask)<<shift;
    }
    for(const [name,flag] of Object.entries(Flags)) {
        const value=config[name] ?? config[name[0].toLowerCase()+name.slice(1)] ?? false;
        if(typeof value!=='boolean') throw new TypeError(`${name}: expected boolean`);
        if(value) kind |= flag;
    }
    return kind;
}
function decodeItemKind(value, {itemIndex, levelType='normal'}={}) {
    const kind=integer(value,'ItemKind');
    const index=kind & ~modifierMask;
    if(itemIndex!==undefined && integer(itemIndex,'ItemIndex')!==index) throw new Error('Provided ItemIndex does not match decoded base; layout may differ for this family');
    if(!['normal','chaos'].includes(levelType)) throw new Error('levelType must be normal or chaos');
    const result={ItemKind:kind,ItemIndex:index,hex:'0x'+kind.toString(16).toUpperCase(),levelType,upgradeLevel:Number((kind>>13n)&31n)};
    for(const [name,{shift,mask}] of Object.entries(Fields)) result[name==='normal'?levelType:name]=Number((kind>>shift)&mask);
    for(const [name,flag] of Object.entries(Flags)) result[name]=Boolean(kind&flag);
    return result;
}
function selfTest(){
    const assert=require('node:assert/strict');
    const cases=[
        [33555312,{normal:1},33563504n],
        [33555312,{normal:15,extreme:1},4328645488n],
        [33555312,{normal:15,extreme:2},8623612784n],
        [33555312,{normal:15,extreme:5},21508514672n],
        [33555312,{normal:15,extreme:15},64458187632n],
        [33555312,{normal:20,extreme:12},51573326704n],
        [33555312,{normal:20,extreme:12,divine:1},120292803440n],
        [33555312,{normal:20,extreme:12,divine:15},1082365477744n],
        [33555312,{accountsBelonging:true},33559408n],
        [33555312,{characterAttribution:true},34079600n],
        [33555312,{accountsBelonging:true,characterAttribution:true},34083696n],
        [33555312,{special:true},50332528n],
        [33555312,{accountsBelonging:true,special:true},50336624n],
        [33555598,{accountsBelonging:true,characterAttribution:true,special:true},50861198n],
        [33556691,{normal:15},33679571n],
        [33556579,{normal:15,accountsBelonging:true},33683555n],
        [67109244,{chaos:10,accountsBelonging:true},67195260n],
        ...[[0,33560784n],[1,33568976n],[10,33642704n],[12,33659088n]].map(([upgradeLevel,expected])=>[33556688,{upgradeLevel,accountsBelonging:true},expected])
    ];
    for(const [index,config,expected] of cases){
        assert.equal(encodeItemKind(index,config),expected);
        const decoded=decodeItemKind(expected,{levelType:config.chaos!==undefined?'chaos':'normal'});
        assert.equal(decoded.ItemIndex,BigInt(index));
        assert.equal(encodeItemKind(decoded.ItemIndex,decoded),expected);
    }
    console.log(`ItemKind: ${cases.length} sample round trips passed.`);
}
const codec={DurationIndex,Flags,Fields,modifierMask,AmpMasterPotion,encodeItemKind,decodeItemKind,selfTest};
if (typeof module === "object" && module.exports) {
    module.exports = codec;
    if (require.main === module) selfTest();
} else {
    globalThis.cabalItemKind = codec;
}
})();
