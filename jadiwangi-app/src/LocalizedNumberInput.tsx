import React from 'react';
import {TextInput,type TextInputProps} from 'react-native';
import {formatDecimalInput,formatIntegerInput} from './numberInput';
/** Controlled, locale-aware numeric field. Keep dates, IDs and phone numbers separate. */
export function LocalizedNumberInput({decimal=false,value='',onChangeText,...props}:TextInputProps&{decimal?:boolean}){
 const format=decimal?formatDecimalInput:formatIntegerInput;
 const shown=format(value,value);
 return <TextInput {...props} inputMode={decimal?'decimal':'numeric'} keyboardType={decimal?'decimal-pad':'number-pad'} value={shown} onChangeText={text=>onChangeText?.(format(text,shown))}/>;
}
