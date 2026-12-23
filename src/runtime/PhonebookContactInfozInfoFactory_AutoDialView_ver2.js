import PhonebookContactInfozTelInfo_AutoDialView_ver2 from "./PhonebookContactInfozTelInfo_AutoDialView_ver2";
import PhonebookContactInfozInfo_AutoDialView_ver2 from "./PhonebookContactInfozInfo_AutoDialView_ver2";

export default class PhonebookContactInfozInfoFactory_AutoDialView_ver2{

    static createPhonebookContactInfozInfoTry( key, title = null, value, type = null, phonebookItem = null  ){
        //const key = pbItem.key;
        if( !key || key.length === 0 ) {
            return null;
        }
        const isTelKey = PhonebookContactInfozInfo_AutoDialView_ver2.isTelKey( key );

        let info;
        // CAREFUL(unknown): コンストラクタの第4引数は type なのに isTelKey を渡しているので type === "phone" にならず、キャプションの無い $tel_* の見出しが "$tel_xxx" のまま。直すと TelsView の見出しが変わる（2026-12）
        if ( isTelKey ) {
            info = new PhonebookContactInfozTelInfo_AutoDialView_ver2( key, title, value, isTelKey, phonebookItem );
        }
        else{
            info = new PhonebookContactInfozInfo_AutoDialView_ver2( key,title, value, isTelKey, phonebookItem );
        }
        return info;
    }

}