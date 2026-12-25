import React from 'react';
import {Image} from 'react-native';
import {c} from './theme';
const icons={
 home:require('../assets/icons/home.png'),order:require('../assets/icons/order.png'),
 washer:require('../assets/icons/washer.png'),ready:require('../assets/icons/ready.png'),
 wallet:require('../assets/icons/wallet.png'),clock:require('../assets/icons/clock.png'),
 chevron:require('../assets/icons/chevron.png'),plus:require('../assets/icons/plus.png'),
 camera:require('../assets/icons/camera.png'),close:require('../assets/icons/close.png'),
 search:require('../assets/icons/search.png'),down:require('../assets/icons/down.png'),
 qris:require('../assets/icons/qris.png'),check:require('../assets/icons/check.png')
} as const;
export type IconName=keyof typeof icons;
export function Icon({name,size=24,color=c.brandDeep}:{name:IconName;size?:number;color?:string}){
 return <Image accessible={false} source={icons[name]} resizeMode="contain" style={{width:size,height:size,tintColor:color,flexShrink:0}}/>;
}
