// Quick shape concepts at prototype size (46 x 30 x 13.5 mm)
which = 0; L=46; W=30; H=13.5;
$fn=72;
module rr(l,w,h,r,er){ // rounded rect slab with edge round er
  hull() for(x=[-1,1],y=[-1,1]) translate([x*(l/2-r),y*(w/2-r),0]) {
    translate([0,0,er]) cylinder(r=r,h=h-2*er);
    translate([0,0,er]) scale([1,1,1]) rotate_extrude() translate([r-er,0]) circle(er);
    translate([0,0,h-er]) rotate_extrude() translate([r-er,0]) circle(er);
  }
}
module pebble(){ hull(){ translate([0,0,3]) scale([L/2,W/2,H-3]) sphere(1,$fn=96);
  translate([0,0,0]) linear_extrude(0.01) scale([L/2-3,W/2-3]) circle(1,$fn=96);
  translate([0,0,3]) linear_extrude(0.01) scale([L/2,W/2]) circle(1,$fn=96);} }
module tile(){ rr(L-2,W,H,7,3.5); }
module capsule(){ hull() for(x=[-1,1]) translate([x*(L/2-W/2),0,0]) {
   translate([0,0,3]) cylinder(r=W/2,h=H-6); translate([0,0,3]) rotate_extrude() translate([W/2-3,0]) circle(3);
   translate([0,0,H-3]) rotate_extrude() translate([W/2-3,0]) circle(3);} }
module details(){ // mic ports, button, LED
  color([0.15,0.15,0.16]) for(x=[-9,9]) translate([x,4,H-0.8]) cylinder(d=4.5,h=2);
  color([0.85,0.45,0.15]) translate([0,-5,H-0.6]) cylinder(d=7,h=1.2);
  color([0.9,0.2,0.2]) translate([-17,-6,H-1.2]) cylinder(d=1.8,h=1.5);
}
module show(){
  color([0.22,0.23,0.25]) intersection(){ children(); translate([-50,-50,-1]) cube([100,100,H+0.5-1.5+1]);} 
  details();
}
if(which==1) show() pebble();
if(which==2) show() tile();
if(which==3) show() capsule();
