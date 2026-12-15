// Three.js is bundled locally so the game can also open from a file URL.
function createStadium(canvas) {
    const T = THREE, tau = Math.PI * 2;
    const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:false});
    renderer.setSize(900,700,false);
    renderer.setPixelRatio(Math.min(2, Math.max(1.25, devicePixelRatio)));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-450,450,350,-350,1,3000);
    camera.position.set(0,1020,660);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const height = SimCore.bowlHeight;
    function group(parent) {
        const g = new T.Group();
        parent.add(g);
        return g;
    }
    function material(color, metalness=0.35, roughness=0.3) {
        return new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide});
    }
    const glow = color => new T.MeshBasicMaterial({color,toneMapped:false,side:T.DoubleSide});
    const steel = material(0xc1d4e3,0.87,0.21), gun = material(0x26364d,0.72);
    const rubber = material(0x09101e,0.12,0.6), gold = material(0xffaf26,0.74,0.2);
    const cyan = glow(0x63efff), white = glow(0xe3faff);
    const team = [0x009cff,0xff3349];
    function mesh(parent,geo,mat,x=0,y=0,z=0) {
        const obj = new T.Mesh(geo,mat);
        obj.position.set(x,y,z);
        parent.add(obj);
        return obj;
    }
    function cylinder(g,m,rt,rb,h,y,x=0,z=0,n=48) {
        return mesh(g,new T.CylinderGeometry(rt,rb,h,n),m,x,y,z);
    }
    function box(g,m,w,h,d,x,y,z) {
        return mesh(g,new T.BoxGeometry(w,h,d),m,x,y,z);
    }
    function ring(g,m,r,t,y) {
        const o = mesh(g,new T.TorusGeometry(r,t,8,144),m,0,y);
        o.rotation.x = Math.PI/2;
        return o;
    }
    function texture(size,draw) {
        const c = document.createElement('canvas');
        c.width = c.height = size;
        draw(c.getContext('2d'),size);
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        tex.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
        return tex;
    }
    // Studio strips reflected by the metal and polished plastic.
    const env = texture(512,(c,s)=>{
        c.fillStyle='#1b2641'; c.fillRect(0,0,s,s);
        for(const [x,y,w,h,color] of [[0,105,512,78,'#a2bad5'],[22,44,105,175,'white'],
            [193,85,32,238,'#88cfff'],[300,18,135,187,'white'],[0,315,512,18,'#98abc0']]){
            c.fillStyle=color; c.fillRect(x,y,w,h);
        }
    });
    env.mapping = T.EquirectangularReflectionMapping;
    scene.environment = env;
    scene.add(new T.HemisphereLight(0xddeaff,0x6786bd,1.05));
    const key = new T.DirectionalLight(0xfff6e5,2.1);
    key.position.set(-440,800,-380);
    scene.add(key);

    const stage = group(scene);
    stage.position.y = -82;
    const ground = texture(1024,(c,s)=>{
        const grad=c.createRadialGradient(512,512,200,512,512,550);
        grad.addColorStop(0,'#28598b'); grad.addColorStop(1,'#050919');
        c.fillStyle=grad; c.fillRect(0,0,s,s);
        c.strokeStyle='#5995c41c';
        for(let i=0;i<s;i+=18){c.strokeRect(i,0,1,s);c.strokeRect(0,i,s,1);}
    });
    mesh(scene,new T.PlaneGeometry(1100,1100),new T.MeshBasicMaterial({map:ground,toneMapped:false}),0,-142).rotation.x=-Math.PI/2;
    cylinder(stage,rubber,353,341,22,-28);
    ring(stage,steel,366,4,77);
    ring(stage,cyan,377,2,43);
    // Concentric molded ribs and alternating track markers are baked onto the curved mesh.
    const finish = texture(2048,(c,s)=>{
        c.translate(s/2,s/2); c.scale(s/650,s/650);
        const grad=c.createRadialGradient(0,0,0,0,0,325);
        for(const [n,col] of [[0,'#426287'],[0.53,'#263d60'],[0.8,'#182944'],[0.9,'#344e6e'],[1,'#0c1527']])grad.addColorStop(n,col);
        c.fillStyle=grad;c.fillRect(-325,-325,650,650);
        function arc(r,w,color,a=0,len=tau) {
            c.beginPath();c.arc(0,0,r,a,a+len);c.lineWidth=w;c.strokeStyle=color;c.stroke();
        }
        for(let r=4;r<325;r+=4) arc(r,0.28,'#e7f7ff18');
        for(const r of [45,51,114,208,214,260,274,299,306])arc(r,1,'#b0ebffa3');
        for(let i=0;i<120;i++){
            c.rotate(tau/120);
            c.fillStyle=i%5?'#79c5ee70':'#cdefff';
            c.fillRect(249,-0.8,i%5?5:10,1.6);
            if(i%5===0){
                arc(287,6,i%10?'#88eaff':'#068ada',0,0.145);
                c.fillStyle='#c8efff50'; c.fillRect(117,-0.5,88,1);
                c.fillStyle='#8acfff80'; c.fillRect(55,-1,8,2);
            }
        }
        for(let i=0;i<6;i++){
            c.rotate(tau/6);
            arc(80,3,'#81e0ff',0,0.6);
            c.beginPath();c.moveTo(8,0);c.lineTo(33,-13);c.lineTo(25,0);c.lineTo(33,13);
            c.fillStyle='#afffff';c.fill();
        }
    });
    const surface = new T.RingGeometry(0,325,192,64);
    const pos = surface.attributes.position;
    for(let i=0;i<pos.count;i++)pos.setZ(i,height(Math.hypot(pos.getX(i),pos.getY(i))));
    surface.computeVertexNormals();
    const enamel = material(0xffffff,0.24,0.4);
    enamel.map=finish;
    mesh(stage,surface,enamel).rotation.x=-Math.PI/2;
    // Hollow outer shell leaves the full center of the bowl open.
    const shell = [[324,74],[329,93],[337,100],[358,100],[371,90],[379,44],[360,-22],[320,-22],[324,74]];
    mesh(stage,new T.LatheGeometry(shell.map(p=>new T.Vector2(...p)),192),gun);
    ring(stage,steel,334,4,97);
    ring(stage,cyan,329,1.6,90);
    ring(stage,rubber,360,4,98);
    for(let i=0;i<24;i++){
        const g=group(stage); g.rotation.y=i*tau/24;
        const m = i%6===0 ? gold : steel;
        cylinder(g,m,4,5,3,101,0,348,6);
        box(g,i%3===0 ? white:cyan,42,2,4,34,101,346).rotation.y=0.1;
        if(i%3===0) {
            box(g,rubber,68,29,22,0,63,375);
            for(let j=-2;j<=2;j++)box(g,steel,5,18,3,j*11,64,387).rotation.z=-0.25;
        }
    }
    const shadowMap=texture(128,(c)=>{
        const g=c.createRadialGradient(64,64,5,64,64,64);
        g.addColorStop(0,'#000000e0');g.addColorStop(1,'#00000000');
        c.fillStyle=g;c.fillRect(0,0,128,128);
    });
    function makeTop(index) {
        const root=group(stage), rotor=group(root), blades=group(rotor);
        const paint=material(0xffffff,0.42,0.19), light=glow(team[index]);
        const shadow=mesh(stage,new T.PlaneGeometry(108,108),new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false}));
        shadow.rotation.x=-Math.PI/2;
        cylinder(rotor,gun,10,2,12,6);
        cylinder(rotor,paint,27,11,11,16);
        cylinder(rotor,steel,32,29,5,23);
        cylinder(rotor,rubber,29,30,7,28);
        ring(rotor,light,30,1.8,25);
        cylinder(rotor,paint,22,27,8,34);
        ring(rotor,gold,17,2,38);
        cylinder(rotor,gun,13,16,5,40,0,0,6);
        cylinder(rotor,steel,10,10,2,43,0,0,6);
        cylinder(rotor,light,7,8,2,45,0,0,6);
        ring(root,light,41,1.2,18);
        const wing=new T.Shape();
        wing.moveTo(16,-7);wing.lineTo(31,-12);wing.lineTo(37,-4);wing.lineTo(32,9);wing.lineTo(25,5);wing.lineTo(17,9);
        wing.closePath();
        const geo=new T.ExtrudeGeometry(wing,{depth:6,bevelSize:1.6,bevelThickness:2,bevelSegments:2});
        const trail=Array.from({length:12},(_,i)=>mesh(stage,new T.SphereGeometry(1,8,6),
            new T.MeshBasicMaterial({color:team[index],transparent:true,opacity:(12-i)/24,depthWrite:false,blending:T.AdditiveBlending})));
        let current;
        function update(b,launch,flight,time) {
            if(current!==b){
                current=b;
                paint.color.set(b.stats.color);
                blades.clear();
                for(let i=0;i<b.stats.blades;i++){
                    const f=group(blades);f.rotation.y=tau*i/b.stats.blades;
                    mesh(f,geo,i%2?steel:paint,0,29).rotation.x=-Math.PI/2;
                    box(f,gold,10,2,3,26,37,-2).rotation.y=-0.3;
                }
            }
            const x=b.x-450,z=b.y-350,r=Math.hypot(x,z);
            const y=height(Math.min(325,r));
            root.position.set(x*(1+flight*0.55),y+launch*60+Math.sin(flight*Math.PI)*130-flight*90,z*(1+flight*0.55));
            root.rotation.set(0,0,0);
            if(!launch)root.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(-x,Math.max(330,1400-r*3.6),-z).normalize());
            root.rotateZ(flight*8+(b.active?Math.sin(time*0.018)*(1-b.spin/b.maxSpin)*0.18:0.83));
            rotor.rotation.y=b.rotation;
            shadow.position.set(x,y+4,z);
            shadow.quaternion.copy(root.quaternion);
            shadow.rotateX(-Math.PI/2);
            shadow.visible=!flight;
            trail.forEach((o,i)=>{
                const p=b.trail[i];
                o.visible=!!p && !flight && !launch;
                if(!o.visible)return;
                o.position.set(p.x,height(Math.hypot(p.x,p.z))+15,p.z);
                o.scale.setScalar((12-i)*(p.boost?1.8:0.75));
            });
        }
        return update;
    }
    function launcher(i){
        const g=group(stage), body=material(team[i],0.36,0.22);
        const side=i?1:-1;
        g.rotation.y=i?Math.PI:0;
        // Grip, locking collar, spool, finger guard and sliding toothed ripcord.
        box(g,rubber,128,30,44,-74,12,0);
        box(g,body,124,12,47,-73,28,0);
        for(let j=0;j<7;j++)box(g,gun,6,32,49,-126+j*11,14,0);
        cylinder(g,steel,27,23,21,-12);
        cylinder(g,rubber,52,42,15,0,0,0,12);
        cylinder(g,body,47,52,26,19,0,0,12);
        cylinder(g,gun,37,41,9,35);
        ring(g,steel,31,3,40);
        cylinder(g,body,25,27,5,42,0,0,8);
        cylinder(g,white,13,14,4,46,0,0,6);
        for(let j=0;j<6;j++)cylinder(g,steel,3,3,4,33,43*Math.cos(j*tau/6),43*Math.sin(j*tau/6),6);
        // Recessed grip, contrasting latch and diagonal traction ribs.
        box(g,gun,84,5,38,-93,35,0);
        box(g,rubber,75,4,31,-94,38,0);
        for(let j=0;j<7;j++)box(g,body,4,3,24,-121+j*9,41,0).rotation.y=-0.36;
        for(const z of [-19,19]) {
            box(g,steel,76,3,2,-91,38,z);
            for(const x of [-130,-55])cylinder(g,steel,3,3,3,39,x,z,6);
        }
        box(g,body,18,34,51,-139,17,0);
        box(g,gun,10,34,53,-145,17,0);
        box(g,gold,14,9,24,-47,35,0);
        box(g,rubber,30,16,23,-28,20,40);
        for(let j=0;j<8;j++){
            const tooth=group(g);
            tooth.rotation.y=j*tau/8;
            box(tooth,steel,5,4,10,0,43,26);
        }
        const rip=group(g);
        box(rip,steel,204,6,8,-28,21,40);
        for(let j=0;j<22;j++)box(rip,white,3,6,6,-111+j*8,21,46);
        box(rip,body,21,15,56,-125,21,40);
        box(rip,rubber,17,17,35,-125,21,40);
        return (lift,power)=>{
            g.visible=lift>0;
            g.position.set(side*(210+190*(1-lift)),124+110*(1-lift),0);
            rip.position.x=-36*power/100-90*(1-lift);
        };
    }
    const tops=[makeTop(0),makeTop(1)], launchers=[launcher(0),launcher(1)];
    function project(b) {
        const x=b.x-450,z=b.y-350;
        const p=new T.Vector3(x,height(Math.hypot(x,z))+28+stage.position.y,z).project(camera);
        return {x:450+450*p.x,y:350-350*p.y};
    }
    return {
        project,
        render(players,lift,powers,flight,time) {
            players.forEach((b,i)=>{
                tops[i](b,lift,b.out?flight:0,time);
                launchers[i](lift,powers[i]);
            });
            renderer.render(scene,camera);
        }
    };
}
