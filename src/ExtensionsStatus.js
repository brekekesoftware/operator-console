import {deleteProperty, setProperty} from "dot-prop";

export default class ExtensionsStatus{

    constructor( operatorConsoleAsParent ) {
        this._operatorConsoleAsParent = operatorConsoleAsParent;
        //this.__ExtensionsStatuses = {};
        // this._OnSetExtensionStatusCallbacks = [];
        // this._OnDeleteExtensionStatusCallbacks = [];
    }

    getOperatorConsoleAsParent(){
        return this._operatorConsoleAsParent;
    }


    // onFlushExtensionStatusEvents( operatorConsoleAsCaller, statusEvents ){
    //     for( let i = 0; i < statusEvents.length; i++ ){
    //         const statusEvent = statusEvents[i];
    //         this._onFlushExtensionStatusEvent( statusEvent );
    //     }
    // }

    // _onFlushExtensionStatusEvent( statusEvent ){
    //     let isDisconnect = false;
    //     switch (statusEvent.status) {
    //         case '-1':
    //             isDisconnect = true;
    //         break;
    //     }
    //     const path = `${statusEvent.user}.callStatus.${statusEvent.talker_id}`
    //
    //     for( let i = 0; i < this._OnBeginExtensionStatusEventCallbacks.length; i++ ){
    //         const func = this._OnBeginExtensionStatusEventCallbacks[i];
    //         func( this, path );
    //     }
    //
    //     if ( isDisconnect ) {
    //         deleteProperty( this.__ExtensionsStatuses,  path );
    //     } else {
    //         setProperty( this.__ExtensionsStatuses, path, statusEvent.status);
    //     }
    // }

    onDeleteExtensionStatusProperty( operatorConsoleAsCaller, extensionsStatus, propertyPath, statusString, extensionStatusEvent ){
        //const extensionId = ExtensionsStatus._getExtensionIdByPropertyPath( propertyPath );
        const extensionId = extensionStatusEvent.user;
        const talkerId = extensionStatusEvent.talker_id;
        //const bRemoved = Object.hasOwn(  extensionsStatus, extensionId ) === false || Object.keys( extensionsStatus[extensionId] ).length === 0 || Object.keys( extensionsStatus[extensionId]["callStatus"] ).length === 0;
        const extensionStatus = extensionsStatus[extensionId];
        let extensionStatusKeys;
        if( extensionStatus ){
            extensionStatusKeys = Object.keys( extensionStatus  );
        }
        else{
            extensionStatusKeys = null;
        }

        // CAREFUL(unknown): 項目があり callStatus が無いと Object.hasOwn(undefined) で TypeError（今は callStatus 無しの項目を作る所が無い）。throw しない形にすると Campon への通知と転送が走る（2026-12）
        const bRemoved =
			Object.hasOwn(  extensionsStatus, extensionId ) === false ||
			!extensionStatusKeys || extensionStatusKeys.length === 0 ||
			( extensionStatus && Object.hasOwn( extensionStatus["callStatus"], talkerId ) === false );
        if( bRemoved ){
            this._operatorConsoleAsParent.getCampon().onDeleteExtensionStatusFromExtensionsStatus( this, extensionId, talkerId  );
        }
    }

    onSetExtensionStatusProperty( operatorConsoleAsCaller, extensionsStatus, propertyPath, statusString, extensionStatusEvent ){
        //const extensionId = ExtensionsStatus._getExtensionIdByPropertyPath( propertyPath );
       // this._operatorConsoleAsParent.getCampon().onSetExtensionStatusFromExtensionsStatus( this, extensionId );
    }

    static _getExtensionIdByPropertyPath( propertyPath ){
        const index = propertyPath.indexOf('.');
        const user = propertyPath.substring(0,index);
        return user;
    }

    // isBusyByExtensionId( extId ){
    //     const b = Object.hasOwn( this.__ExtensionsStatuses, extId );
    //     return b;
    // }

}