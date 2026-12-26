import React,{useEffect,useRef} from 'react';
import {Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c} from './PayrollScreen';

export type DropdownOption<T extends string>={value:T;label:string};
type Props<T extends string>={
 label:string;
 value?:T;
 options:ReadonlyArray<DropdownOption<T>>;
 expanded:boolean;
 onExpandedChange:(expanded:boolean)=>void;
 onChange:(value:T)=>void;
 disabled?:boolean;
 placeholder?:string;
 compact?:boolean;
};

/** Lightweight inline dropdown for Expo Go and web. Expands in the parent scroll
 * rather than overlaying/clipping other fields or requiring another native module. */
export function FilterDropdown<T extends string>({label,value,options,expanded,onExpandedChange,onChange,disabled=false,placeholder='Pilih opsi',compact=false}:Props<T>){
 const unavailable=disabled||!options.length;
 const open=expanded&&!unavailable;
 const current=options.find(option=>option.value===value);
 const trigger=useRef<React.ComponentRef<typeof Pressable>>(null);
 useEffect(()=>{if(unavailable&&expanded)onExpandedChange(false)},[unavailable,expanded,onExpandedChange]);
 function choose(option:T){
  if(unavailable)return;
  onExpandedChange(false);
  if(option!==value)onChange(option);
  // Browser focus must not scroll the surrounding report when the menu collapses.
  if(Platform.OS==='web')(trigger.current as unknown as {focus?:(options:{preventScroll:boolean})=>void}|null)?.focus?.({preventScroll:true});
 }
 return <View style={[s.wrap,compact&&s.compactWrap]}>
  <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{text:current?.label??placeholder}} accessibilityState={{expanded:open,disabled:unavailable}} disabled={unavailable} onPress={()=>onExpandedChange(!open)} style={[s.trigger,compact&&s.compactTrigger,open&&s.open,unavailable&&s.disabled]}>
   <Text numberOfLines={compact?undefined:2} style={[s.value,compact&&s.compactValue,!current&&s.muted]}>{current?.label??placeholder}</Text>
   <Text accessibilityElementsHidden importantForAccessibility="no" style={s.chevron}>{open?'▴':'▾'}</Text>
  </Pressable>
  {open&&<View style={s.menu}>
   {options.map(option=>{const selected=option.value===value;return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{selected}} onPress={()=>choose(option.value)} style={({pressed})=>[s.option,compact&&s.compactOption,(selected||pressed)&&s.selected]}>
    <Text style={[s.optionLabel,compact&&s.compactValue,selected&&s.selectedLabel]}>{option.label}</Text>
    {selected&&<Text accessibilityElementsHidden importantForAccessibility="no" style={s.check}>✓</Text>}
   </Pressable>})}
  </View>}
 </View>;
}
const s=StyleSheet.create({
 wrap:{gap:4},
 compactWrap:{minWidth:0},
 compactTrigger:{minWidth:0,paddingHorizontal:8,gap:6},
 compactValue:{minWidth:0,fontSize:13},
 compactOption:{paddingHorizontal:8,gap:4},
 trigger:{minHeight:46,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,borderWidth:1,borderColor:c.border,borderRadius:10,paddingVertical:10,paddingHorizontal:12,backgroundColor:c.input},
 open:{borderColor:'#BC9AFF'},
 disabled:{opacity:.45},
 value:{flex:1,color:c.text,fontSize:14,fontWeight:'700'},
 muted:{color:c.muted},
 chevron:{color:'#BC9AFF',fontSize:19,fontWeight:'700'},
 menu:{padding:4,borderWidth:1,borderColor:c.border,borderRadius:10,backgroundColor:c.surface,gap:2},
 option:{minHeight:44,paddingVertical:10,paddingHorizontal:12,borderRadius:7,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 selected:{backgroundColor:'#38265B'},
 optionLabel:{color:c.text,flex:1,fontSize:14},
 selectedLabel:{color:'#E2D5FF',fontWeight:'700'},
 check:{color:'#BC9AFF',fontWeight:'800'},
});
