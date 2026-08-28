'use client';

import React, { useRef, useState } from 'react';
import Keyboard from 'react-simple-keyboard';
import 'react-simple-keyboard/build/css/index.css';

interface IPAKeyboardProps {
  inputName: string;
  onChange: (input: string) => void;
  value: string;
}

export function IPAKeyboard({ inputName, onChange, value }: IPAKeyboardProps) {
  const keyboard = useRef<any>(null);
  const [layoutName, setLayoutName] = useState('default');

  const onKeyPress = (button: string) => {
    if (button === '{shift}' || button === '{lock}') {
      handleShift();
    }
  };

  const handleShift = () => {
    setLayoutName(layoutName === 'default' ? 'shift' : 'default');
  };

  const keyboardOptions = {
    layout: {
      default: [
        'iː ɪ ʊ uː e ɜː ɔː æ ʌ ɑː ɒ ə',
        'eɪ aɪ ɔɪ əʊ aʊ ɪə eə ʊə',
        'p b t d k ɡ f v θ ð s z',
        'ʃ ʒ h m n ŋ l r j w tʃ dʒ',
        '/ ˈ ˌ . ( ) {bksp}'
      ],
      shift: [
        'iː ɪ ʊ uː e ɜː ɔː æ ʌ ɑː ɒ ə',
        'eɪ aɪ ɔɪ əʊ aʊ ɪə eə ʊə',
        'p b t d k ɡ f v θ ð s z',
        'ʃ ʒ h m n ŋ l r j w tʃ dʒ',
        '/ ˈ ˌ . ( ) {bksp}'
      ]
    },
    display: {
      '{bksp}': 'delete',
      '{shift}': 'shift',
      '{lock}': 'caps',
    }
  };

  return (
    <div className="bg-slate-50 p-2 rounded-md border border-slate-200 mt-2 text-black ipa-keyboard-wrapper">
      <style dangerouslySetInnerHTML={{__html: `
        .ipa-keyboard-wrapper .hg-button {
          height: 35px;
          font-size: 16px;
        }
      `}} />
      <Keyboard
        keyboardRef={r => (keyboard.current = r)}
        layoutName={layoutName}
        onChange={onChange}
        onKeyPress={onKeyPress}
        layout={keyboardOptions.layout}
        display={keyboardOptions.display}
        inputName={inputName}
        value={value}
      />
    </div>
  );
}
