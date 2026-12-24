import React, {useLayoutEffect, useRef, useState} from 'react';
import InputNumber from "antd/lib/input-number";

//Number field that reports a value only when it is confirmed (blur, Enter, step buttons), not on every keystroke.
//onCommit( number ) is not called for an empty field; the field goes back to `value`.
export default function CommitNumberInput( { value, onCommit, ...inputNumberProps } ){
    const [ draft, setDraft ] = useState( value );
    const draftRef = useRef( value );
    const rootRef = useRef( null );

    const updateDraft = ( n ) => {
        draftRef.current = n;
        setDraft( n );
    };

    const commit = () => {
        const n = draftRef.current;
        if( n === null || n === undefined ){
            updateDraft( value );
            return;
        }
        if( n !== value ){
            onCommit( n );
        }
    };

    useLayoutEffect( () => updateDraft( value ), [ value ] );

    //Editor widgets call preventDefault() on mousedown, so clicking one selects it without blurring this field.
    //Blur here first; otherwise the draft would be committed to the newly selected widget.
    useLayoutEffect( () => {
        const onPointerDown = ( ev ) => {
            const eRoot = rootRef.current;
            if( !eRoot.contains( ev.target ) && eRoot.contains( document.activeElement ) ){
                document.activeElement.blur();
            }
        };
        document.addEventListener( "pointerdown", onPointerDown, true );
        return () => document.removeEventListener( "pointerdown", onPointerDown, true );
    }, [] );

    //onBlur is on the wrapper because it must run after InputNumber's own blur handling (rounding, min/max).
    return (
        <div ref={rootRef} style={{width:"100%"}} onBlur={commit}>
            <InputNumber {...inputNumberProps} value={draft} onChange={updateDraft} onStep={commit} onPressEnter={commit}/>
        </div>
    );
}
