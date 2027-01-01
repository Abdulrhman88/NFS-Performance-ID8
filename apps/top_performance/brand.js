'use strict';
// Artwork supplied by the owner. Coordinates in the 650 x 132 TOP design space.
const paths = [
[[2,25],[41,3],[618,3],[633,5],[643,10],[647,20],[645,33],[639,47],[627,61],[615,68],[600,71],[478,71],[461,74],[453,79],[448,84],[434,112],[425,121],[414,127],[391,132],[180,132],[169,129],[164,122],[167,110],[184,75],[193,62],[207,52],[221,47],[230,45],[388,45],[337,68],[234,68],[218,72],[210,81],[200,103],[200,109],[205,110],[390,110],[402,106],[410,94],[425,64],[435,51],[449,48],[597,48],[608,44],[616,31],[614,25],[608,24],[173,24],[162,27],[154,37],[114,131],[84,131],[124,34],[123,28],[117,24]],
[[440,131],[474,105],[493,96],[510,93],[560,93],[525,119],[510,127],[492,131]]];
function mark(cv,x,y,w){
    const k=w/650;
    for(const path of paths) cv.fill(path.map(([a,b])=>[x+(a-325)*k,y+(b-66)*k]),'#e5edf8');
}
function welcome(cv){
    cv.clear('#000000');
    mark(cv,800,192,754);
    function word(text,y,size,width,color){
        const opts={font:'bold',align:'center'};
        opts.spacing=(width-cv.textWidth(text,size,opts))/(text.length-1);
        cv.text(text,800,y,size,color,opts);
    }
    word('PERFORMANCE',346,76,744,'#ffffff');
    word('THE ONLY OPTION',403,36,524,'#e5edf8');
    for(const x of [428,1082]){
        cv.line(x,384,x+90,384,6,'#469eff');
        cv.line(x,397,x+90,397,6,'#185fc8');
    }
}
module.exports={mark,welcome,paths};
