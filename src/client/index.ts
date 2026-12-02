import { DataFile } from "../global/dataFile.type";
import cookie from "js-cookie";
import getHash from "../global/getHash";
import { EncFile } from "../global/encFile.type";
import {
    decryptStringToUint8Array,
    decryptStringToString,
    convUint8ArrayToString,
} from "ez-encrypt";

const key_cookieName = "aealk_key";

export type AEALK_Opt = {
    //数据根目录。开头带斜杠结尾无斜杠，如果是根目录则用空值
    rootPath: string;
    cookiePath?: string;
};
export default async function AEALK(opt: AEALK_Opt) {
    const cookiePath: string =
        opt.cookiePath === undefined ? "/" : opt.cookiePath;

    let initIsSu: boolean | null = null;
    const dataFile: DataFile | null = await (async () => {
        const res = await fetch(`${opt.rootPath}/data.json`);
        if (res.ok) {
            return JSON.parse(await res.text()) as DataFile;
        } else {
            initIsSu = false;
            return null;
        }
    })();

    /**
     * 获取密钥所属等级
     * @param key 密钥
     * @returns 返回等级值，密钥错误则返回false，其它错误则返回null
     */
    function getKeyLevel(key: string): number | false | null {
        if (dataFile) {
            //console.log(dataFile);
            const kh = getHash(key);
            //console.log(kh);
            for (let i = 0; i < dataFile.levelKeyHash.length; i++) {
                if (dataFile.levelKeyHash[i] === kh) return i;
            }
            return false;
        } else return null;
    }

    /**
     * 验证并导入密钥至cookie
     * @param key 密钥
     * @returns 成功返回true，否则返回false
     */
    function checkAndInputKey(key: string): boolean {
        const kl = getKeyLevel(key);
        //console.log(kl);
        if (kl !== false && kl !== null) {
            cookie.set(key_cookieName, key, {
                secure: true,
                sameSite: "strict",
                path: cookiePath,
                expires: 60,
            });
            return true;
        } else return false;
    }

    function getKeyFromCookie(): string | undefined {
        return cookie.get(key_cookieName);
    }

    function clearKeyFromCookie(): void {
        cookie.remove(key_cookieName);
    }

    /**
     * 获取解密后的文件
     * @param path 路径，基于root的路径，开头无需斜杠
     * @param useFullPath 是否使用完整路径，如果为true，将直接使用path作为fetch的参数
     * @param key 密钥，留空则自动读取cookie
     * @returns 成功则返回文件内容；获取文件失败返回1；密钥错误返回2；权限不够返回3
     */
    async function getUint8ArrayFromFile(
        path: string,
        useFullPath: boolean = false,
        key: string | null = null,
    ): Promise<Uint8Array | number> {
        if (dataFile) {
            const k = key == null ? getKeyFromCookie() : key;

            if (k) {
                const res = await fetch(
                    useFullPath ? path : `${opt.rootPath}/${path}.enc.json`,
                );
                if (res.ok) {
                    const ef: EncFile = JSON.parse(await res.text()) as EncFile;
                    const kl = getKeyLevel(k);
                    if (kl !== false && kl !== null) {
                        try {
                            if (kl < ef.level) return 3;

                            const allKey: string[] = [k];
                            for (let i = 1; i <= kl; i++) {
                                let tmpKey = allKey[i - 1];

                                allKey.push(
                                    decryptStringToString(
                                        dataFile.levelKeyEnc[kl - i],
                                        tmpKey,
                                    ),
                                );
                            }

                            let fileKey: string = "";
                            for (let i = 0; i <= ef.level; i++) {
                                fileKey += allKey[allKey.length - 1 - i];
                            }

                            return decryptStringToUint8Array(
                                ef.encContent,
                                fileKey,
                            );
                        } catch {
                            return 2;
                        }
                    } else return 2;
                } else return 1;
            } else return 2;
        } else return 1;
    }
    /**
     * 获取解密后的文件
     * @param path 路径，基于root的路径，开头无需斜杠
     * @param useFullPath 是否使用完整路径，如果为true，将直接使用path作为fetch的参数
     * @param key 密钥，留空则自动读取cookie
     * @returns 成功则返回文件内容；获取文件失败返回1；密钥错误返回2；权限不够返回3
     */
    async function getStringFromFile(
        path: string,
        useFullPath: boolean = false,
        key: string | null = null,
    ): Promise<string | number> {
        const ret = await getUint8ArrayFromFile(path, useFullPath, key);
        if (typeof ret === "number") return ret;
        else return convUint8ArrayToString(ret);
    }
    /**
     * 获取解密后的文件
     * @param path 路径，基于root的路径，开头无需斜杠
     * @param useFullPath 是否使用完整路径，如果为true，将直接使用path作为fetch的参数
     * @param key 密钥，留空则自动读取cookie
     * @returns 成功则返回文件内容；获取文件失败返回1；密钥错误返回2；权限不够返回3
     */
    async function getBlobFromFile(
        path: string,
        useFullPath: boolean = false,
        key: string | null = null,
    ): Promise<Blob | number> {
        const ret = await getUint8ArrayFromFile(path, useFullPath, key);
        if (typeof ret === "number") return ret;
        else return new Blob([ret as BlobPart]);
    }

    /**
     * 获取密钥
     * @param level 获取目标密钥的等级
     * @param key 密钥，留空则自动读取cookie
     * @returns 成功后返回string密钥。获取数据失败返回1；密钥错误返回2；权限不够返回3
     */
    function getKey(
        level: number,
        key: string | null = null,
    ): string | number {
        if (dataFile) {
            const k = key == null ? getKeyFromCookie() : key;
            if (k) {
                const kl = getKeyLevel(k);
                if (kl !== false && kl !== null) {
                    if (kl < level) return 3;
                    try {
                        if (level == kl) return k;
                        
                        const allKey: string[] = [k];
                        for (let i = kl; i>=0 ; i--) {
                            let tmpKey = allKey[kl - i];
                            
                            let dec = decryptStringToString(
                                dataFile.levelKeyEnc[i - 1],
                                tmpKey,
                            );
                            if (level == i - 1) return dec;
                            else allKey.push(dec);
                        }
                    } catch {
                        return 2;
                    }
                } else return 2;
            } else return 2;
        } else return 1;
        return 1;
    }

    if (initIsSu === null) initIsSu = true;
    return {
        initIsSu,
        getKeyLevel,
        checkAndInputKey,
        getKeyFromCookie,
        //dataFile,
        clearKeyFromCookie,
        getUint8ArrayFromFile,
        getStringFromFile,
        getBlobFromFile,
        getKey,
    };
}