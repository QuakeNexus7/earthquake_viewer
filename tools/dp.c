// Douglas-Peucker (反復版)。stdin: n tol, 続けて n 個の x y。stdout: 残す点の添字
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
static double *X,*Y;
static double dist2(int i,int a,int b){
  double dx=X[b]-X[a],dy=Y[b]-Y[a],l=dx*dx+dy*dy;
  if(l==0){double ex=X[i]-X[a],ey=Y[i]-Y[a];return ex*ex+ey*ey;}
  double t=((X[i]-X[a])*dx+(Y[i]-Y[a])*dy)/l; if(t<0)t=0; if(t>1)t=1;
  double px=X[a]+t*dx-X[i],py=Y[a]+t*dy-Y[i];return px*px+py*py;
}
int main(int argc,char**argv){
  int n; double tol;
  while(scanf("%d %lf",&n,&tol)==2){
    if(n<0)return 1;
    if(n==0){printf("0\n\n");continue;} // keep[-1] への書き込み(ヒープ破壊)を防ぐ
    X=malloc(n*sizeof(double));Y=malloc(n*sizeof(double));
    if(!X||!Y)return 1;
    for(int i=0;i<n;i++){if(scanf("%lf %lf",&X[i],&Y[i])!=2){X[i]=0;Y[i]=0;}} // 読めなかった点は未初期化のまま使わない
    char*keep=calloc(n,1);int*st=malloc(sizeof(int)*(2*n+4));int sp=0;
    if(!keep||!st)return 1;
    keep[0]=1;if(n>1)keep[n-1]=1;st[sp++]=0;st[sp++]=n-1;double t2=tol*tol;
    while(sp){int b=st[--sp],a=st[--sp];if(b-a<2)continue;
      double m=-1;int mi=-1;for(int i=a+1;i<b;i++){double d=dist2(i,a,b);if(d>m){m=d;mi=i;}}
      if(m>t2){keep[mi]=1;st[sp++]=a;st[sp++]=mi;st[sp++]=mi;st[sp++]=b;}
    }
    int c=0;for(int i=0;i<n;i++)c+=keep[i];printf("%d\n",c);
    for(int i=0;i<n;i++)if(keep[i])printf("%d ",i);printf("\n");
    free(X);free(Y);free(keep);free(st);
  }
  return 0;
}
