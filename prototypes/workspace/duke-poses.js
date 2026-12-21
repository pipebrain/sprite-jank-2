// Stock Duke3D tile numbers checked against the supplied DEFS.CON, GAME.CON
// and ART directories. Each entry names the first tile of one or more
// five-view poses. Several actions reuse the same drawings at different speeds.
// Keep one copy of each pose. Never execute scripts supplied by an archive.
const actors=[
  ['LIZTROOP','Assault Trooper',[
    ['Walk',1680,4],['Jetpack',1720,2],['Crouch',1744,2]
  ]],
  ['PIGCOP','Pig Cop',[
    ['Walk',2000,4],['Shoot',2030,2],['Dive',2040,2],['Dive shot',2050,1]
  ]],
  ['LIZMAN','Enforcer',[
    ['Walk',2120,4],['Think',2140,2],['Jump',2165,3],['Shoot',2190,2]
  ]],
  ['OCTABRAIN','Octabrain',[['Hover',1820,4],['Shoot',1840,1]]],
  ['COMMANDER','Assault Commander',[['Hover',1920,3],['Spin',1915,1],['Shoot',1940,1]]],
  ['SHARK','Shark',[['Swim',1550,8]]],
  ['BOSS1','Battlelord',[['Run',2630,6],['Shoot',2660,2],['Lob',2670,2]]],
  ['BOSS2','Overlord',[['Walk',2710,4],['Shoot',2730,2],['Lob',2740,2]]],
  ['BOSS3','Cycloid Emperor',[['Walk',2760,4],['Attack',2780,4]]],
  ['APLAYER','Player',[
    ['Stand',1405,1],['Jetpack',1420,1],['Walk',1425,4],['Kick',1445,2],
    ['Jump',1455,4],['Crawl',1491,3],['Swim',1780,4],['Tread water',1800,2]
  ]]
];

// Native tiles run from front through the actor facing screen left to back.
// The three opposite views reflect these drawings. Mark them explicitly so
// the reconstruction tool excludes them from its independent inputs.
const angles=['S','SW','W','NW','N','NE','E','SE'];
export function dukePoses(tiles){
  const entries=[];
  for(const [id,title,actions] of actors){
    const frames=[];
    for(const [name,base,count] of actions){
      for(let step=0;step<count;step++){
        const first=base+step*5;
        // Partial rotations exist in the original data. Leave those tiles
        // available individually instead of borrowing another pose's views.
        if(![0,1,2,3,4].every(i=>tiles.has(first+i)))continue;
        const pose=name+' '+(step+1);
        angles.forEach((angle,i)=>frames.push({
          tile:first+Math.min(i,8-i),angle,pose,mirrored:i>4
        }));
      }
    }
    if(frames.length)entries.push({id,base:actions[0][1],label:title+' · '+id,frames});
  }
  return entries;
}
