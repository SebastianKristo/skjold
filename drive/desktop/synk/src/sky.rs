//! Windows Cloud Files. Bare metadata opprettes ved synk. Windows ber selv om innhold
//! ved lesing, og en stabil server-ID følger filen gjennom flytting og navnebytte.
use crate::{
    api::{Api, ApiFeil},
    modell::Entry,
};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    io,
    mem::{offset_of, size_of},
    os::windows::ffi::OsStrExt,
    path::Path,
    ptr::{null, null_mut},
    sync::{LazyLock, Mutex},
};
use windows_sys::Win32::{
    Foundation::*,
    Storage::{CloudFilters::*, FileSystem::*},
};

static KLIENTER: LazyLock<Mutex<HashMap<i64, Api>>> = LazyLock::new(Default::default);
pub struct Sky(i64);

fn bred(p: &Path) -> Vec<u16> {
    p.as_os_str().encode_wide().chain([0]).collect()
}
fn sjekk(hr: i32) -> io::Result<()> {
    if hr < 0 {
        Err(io::Error::other(format!(
            "Windows Cloud Files (0x{:08X}). Bruk en lokal NTFS-mappe utenfor andre skytjenester.",
            hr as u32
        )))
    } else {
        Ok(())
    }
}

impl Sky {
    pub fn koble(rot: &Path, bruker: &str, api: &Api) -> io::Result<Self> {
        Self::koble_med(rot, bruker, api, true)
    }

    fn koble_med(rot: &Path, bruker: &str, api: &Api, moderne: bool) -> io::Result<Self> {
        let mappe = rot;
        let rot = bred(rot);
        let id = Sha256::digest(format!("Skjold Drive\0{}\0{}", api.base, bruker));
        let navn = bred(Path::new("Skjold Drive"));
        let versjon = bred(Path::new("0.1.4"));
        let reg = CF_SYNC_REGISTRATION {
            StructSize: size_of::<CF_SYNC_REGISTRATION>() as u32,
            ProviderName: navn.as_ptr(),
            ProviderVersion: versjon.as_ptr(),
            ProviderId: windows_sys::core::GUID::from_u128(0x1bc53e0d_b277_4098_a939_552c8b2f49c1),
            SyncRootIdentity: id.as_ptr().cast(),
            SyncRootIdentityLength: id.len() as u32,
            ..Default::default()
        };
        let mut policy = CF_SYNC_POLICIES::default();
        policy.StructSize = size_of::<CF_SYNC_POLICIES>() as u32;
        policy.Hydration.Primary = CF_HYDRATION_POLICY_FULL;
        policy.Population.Primary = CF_POPULATION_POLICY_ALWAYS_FULL;
        policy.InSync = CF_INSYNC_POLICY_TRACK_FILE_LAST_WRITE_TIME;
        let callbacks = [
            CF_CALLBACK_REGISTRATION {
                Type: CF_CALLBACK_TYPE_FETCH_DATA,
                Callback: Some(hent),
            },
            CF_CALLBACK_REGISTRATION {
                Type: CF_CALLBACK_TYPE_NONE,
                Callback: None,
            },
        ];
        let mut key = 0;
        // Ingen UPDATE eller avregistrering: ta aldri over en annen leverandørs mappe.
        // Bufferen har plass til den variable identiteten etter standardhodet.
        unsafe {
            let mut buf = vec![0u64; 1024];
            let mut n = 0;
            let hr = CfGetSyncRootInfoByPath(
                rot.as_ptr(),
                CF_SYNC_ROOT_INFO_STANDARD,
                buf.as_mut_ptr().cast(),
                (buf.len() * 8) as u32,
                &mut n,
            );
            if hr >= 0 {
                let info = &*buf.as_ptr().cast::<CF_SYNC_ROOT_STANDARD_INFO>();
                let start = offset_of!(CF_SYNC_ROOT_STANDARD_INFO, SyncRootIdentity);
                let bytes = std::slice::from_raw_parts(buf.as_ptr().cast::<u8>(), buf.len() * 8);
                if info.SyncRootIdentityLength as usize != id.len()
                    || bytes[start..start + id.len()] != id[..]
                {
                    return Err(io::Error::other(
                        "Mappen tilhører en annen skykonto. Velg en egen mappe for Skjold Drive.",
                    ));
                }
            }
            // Opprett Cloud Files-roten også på systemer der Explorer registrerer
            // skallet asynkront. Aldri avregistrer kontoens eksisterende filer.
            if hr < 0 {
                sjekk(CfRegisterSyncRoot(
                    rot.as_ptr(),
                    &reg,
                    &policy,
                    CF_REGISTER_FLAG_DISABLE_ON_DEMAND_POPULATION_ON_ROOT
                        | CF_REGISTER_FLAG_MARK_IN_SYNC_ON_ROOT,
                ))
                .map_err(|e| io::Error::other(format!("Registrering av skyfiler: {e}")))?;
            }
            // Windows kan bruke litt tid på å gjøre registreringen tilgjengelig.
            for vent in [0, 50, 150, 300, 500, 1000, 2000] {
                if vent != 0 {
                    std::thread::sleep(std::time::Duration::from_millis(vent));
                }
                let resultat = CfConnectSyncRoot(
                    rot.as_ptr(),
                    callbacks.as_ptr(),
                    null(),
                    CF_CONNECT_FLAG_BLOCK_SELF_IMPLICIT_HYDRATION,
                    &mut key,
                );
                if resultat >= 0 {
                    break;
                }
                if vent == 2000 || !matches!(resultat as u32, 0x80070057 | 0x80070178 | 0x80070002)
                {
                    return Err(io::Error::other(format!(
                        "Tilkobling til skyfilene feilet (0x{:08X})",
                        resultat as u32
                    )));
                }
            }
        }
        KLIENTER.lock().unwrap().insert(key, api.clone());
        let sky = Self(key);
        if moderne {
            if let Err(e) = crate::utforsker::registrer(mappe, &id) {
                log::warn!("Filutforsker støtter ikke skyfilmenyen her: {e}");
                #[cfg(test)]
                panic!("Registrering hos Filutforsker: {e:?}");
            }
        }

        Ok(sky)
    }
}

impl Drop for Sky {
    fn drop(&mut self) {
        KLIENTER.lock().unwrap().remove(&self.0);
        // Windows beholder registreringen og filene mellom oppstarter.
        unsafe {
            CfDisconnectSyncRoot(self.0);
        }
    }
}

fn identitet(e: &Entry) -> io::Result<Vec<u8>> {
    let id = serde_json::to_vec(&(&e.id, &e.etag))?;
    if e.id.is_empty() || e.etag.is_empty() || id.len() > 4096 {
        return Err(io::Error::other("Ugyldig filidentitet fra Drive"));
    }
    Ok(id)
}

pub fn plassholder(p: &Path, e: &Entry, oppdater: bool) -> io::Result<()> {
    let id = identitet(e)?;
    let tid = e
        .mtime
        .checked_add(11644473600000)
        .and_then(|v| v.checked_mul(10000))
        .ok_or_else(|| io::Error::other("Ugyldig fildato"))?;
    let meta = CF_FS_METADATA {
        BasicInfo: FILE_BASIC_INFO {
            LastWriteTime: tid,
            FileAttributes: FILE_ATTRIBUTE_NORMAL,
            ..Default::default()
        },
        FileSize: e
            .size
            .try_into()
            .map_err(|_| io::Error::other("For stor fil"))?,
    };
    if oppdater {
        // VERIFY_IN_SYNC verner mot en samtidig lokal redigering.
        return med_fil(p, |h| unsafe {
            CfUpdatePlaceholder(
                h,
                &meta,
                id.as_ptr().cast(),
                id.len() as u32,
                null(),
                0,
                CF_UPDATE_FLAG_VERIFY_IN_SYNC
                    | CF_UPDATE_FLAG_MARK_IN_SYNC
                    | CF_UPDATE_FLAG_DEHYDRATE,
                null_mut(),
                null_mut(),
            )
        });
    }
    let dir = bred(
        p.parent()
            .ok_or_else(|| io::Error::other("Mangler mappe"))?,
    );
    let navn = bred(Path::new(
        p.file_name()
            .ok_or_else(|| io::Error::other("Mangler filnavn"))?,
    ));
    let mut info = CF_PLACEHOLDER_CREATE_INFO {
        RelativeFileName: navn.as_ptr(),
        FsMetadata: meta,
        FileIdentity: id.as_ptr().cast(),
        FileIdentityLength: id.len() as u32,
        Flags: CF_PLACEHOLDER_CREATE_FLAG_MARK_IN_SYNC,
        ..Default::default()
    };
    let mut antall = 0;
    unsafe {
        sjekk(CfCreatePlaceholders(
            dir.as_ptr(),
            &mut info,
            1,
            CF_CREATE_FLAG_NONE,
            &mut antall,
        ))?;
    }
    sjekk(info.Result)?;
    if antall != 1 {
        return Err(io::Error::other("Windows opprettet ikke skyfilen"));
    }
    Ok(())
}

fn med_fil(p: &Path, f: impl FnOnce(HANDLE) -> i32) -> io::Result<()> {
    let navn = bred(p);
    // Et nylig lukket dokument kan fortsatt ha en ventende oplock-endring.
    // Hold referansen gjennom hele operasjonen. Ikke gjenta en utført endring.
    for vent in [0, 30, 100, 250, 500] {
        if vent != 0 {
            std::thread::sleep(std::time::Duration::from_millis(vent));
        }
        let mut h = null_mut();
        unsafe {
            let hr = CfOpenFileWithOplock(
                navn.as_ptr(),
                CF_OPEN_FILE_FLAG_WRITE_ACCESS | CF_OPEN_FILE_FLAG_EXCLUSIVE,
                &mut h,
            );
            if matches!(hr as u32, 0x80070006 | 0x80070020 | 0x80070021) {
                continue;
            }
            sjekk(hr)?;
            if !CfReferenceProtectedHandle(h) {
                CfCloseHandle(h);
                continue;
            }
            let fil = CfGetWin32HandleFromProtectedHandle(h);
            if fil.is_null() || fil == INVALID_HANDLE_VALUE {
                CfReleaseProtectedHandle(h);
                CfCloseHandle(h);
                continue;
            }
            let resultat = f(fil);
            CfReleaseProtectedHandle(h);
            CfCloseHandle(h);
            return sjekk(resultat);
        }
    }
    Err(io::Error::other("Filen er i bruk. Lukk den og prøv igjen."))
}

pub fn kun_sky(m: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes()
        & (FILE_ATTRIBUTE_OFFLINE
            | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
            | FILE_ATTRIBUTE_RECALL_ON_OPEN)
        != 0
}

// Kun etter fullført opplasting. Behold innholdet på disken.
pub fn lastet_opp(p: &Path, e: &Entry) -> io::Result<()> {
    use std::os::windows::fs::MetadataExt;
    let id = identitet(e)?;
    let m = p.metadata()?;
    let finnes = m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0;
    med_fil(p, |h| unsafe {
        if finnes {
            CfUpdatePlaceholder(
                h,
                null(),
                id.as_ptr().cast(),
                id.len() as u32,
                null(),
                0,
                CF_UPDATE_FLAG_MARK_IN_SYNC,
                null_mut(),
                null_mut(),
            )
        } else {
            CfConvertToPlaceholder(
                h,
                id.as_ptr().cast(),
                id.len() as u32,
                CF_CONVERT_FLAG_MARK_IN_SYNC,
                null_mut(),
                null_mut(),
            )
        }
    })
}

fn overfor(
    i: &CF_CALLBACK_INFO,
    pos: i64,
    len: i64,
    data: Option<&[u8]>,
    status: i32,
) -> io::Result<()> {
    let op = CF_OPERATION_INFO {
        StructSize: size_of::<CF_OPERATION_INFO>() as u32,
        Type: CF_OPERATION_TYPE_TRANSFER_DATA,
        ConnectionKey: i.ConnectionKey,
        TransferKey: i.TransferKey,
        RequestKey: i.RequestKey,
        ..Default::default()
    };
    let mut param = CF_OPERATION_PARAMETERS {
        ParamSize: (offset_of!(CF_OPERATION_PARAMETERS, Anonymous)
            + size_of::<CF_OPERATION_PARAMETERS_0_0>()) as u32,
        Anonymous: CF_OPERATION_PARAMETERS_0 {
            TransferData: CF_OPERATION_PARAMETERS_0_0 {
                CompletionStatus: status,
                Offset: pos,
                Length: len,
                Buffer: data.map_or(null(), |b| b.as_ptr().cast()),
                ..Default::default()
            },
        },
    };
    unsafe { sjekk(CfExecute(&op, &mut param)) }
}

// Windows eier pekerne bare frem til callbacken returnerer. Ingen peker sendes
// videre til andre tråder. Nettverks-I/O skjer uten lås på klientregisteret.
unsafe extern "system" fn hent(
    info: *const CF_CALLBACK_INFO,
    params: *const CF_CALLBACK_PARAMETERS,
) {
    let i = &*info;
    let q = (*params).Anonymous.FetchData;
    let mut pos = q.RequiredFileOffset;
    let slutt = pos.saturating_add(q.RequiredLength).min(i.FileSize);
    let resultat =
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> Result<(), ApiFeil> {
            if pos < 0
                || slutt <= pos
                || i.FileIdentity.is_null()
                || !(1..=4096).contains(&i.FileIdentityLength)
            {
                return Err(ApiFeil::Konflikt);
            }
            let raw = std::slice::from_raw_parts(
                i.FileIdentity.cast::<u8>(),
                i.FileIdentityLength as usize,
            );
            let (id, etag): (String, String) =
                serde_json::from_slice(raw).map_err(|_| ApiFeil::Konflikt)?;
            let api = KLIENTER
                .lock()
                .unwrap()
                .get(&i.ConnectionKey)
                .cloned()
                .ok_or(ApiFeil::Uautorisert)?;
            api.les_omrade(
                &id,
                &etag,
                i.FileSize as u64,
                pos as u64,
                (slutt - pos) as u64,
                |start, b| {
                    overfor(i, start as i64, b.len() as i64, Some(b), 0)?;
                    pos += b.len() as i64;
                    Ok(())
                },
            )
        }));
    let status = match resultat {
        Ok(Ok(())) => return,
        Ok(Err(ApiFeil::Konflikt)) => STATUS_CLOUD_FILE_NOT_IN_SYNC,
        Ok(Err(ApiFeil::Nett(_))) => STATUS_CLOUD_FILE_NETWORK_UNAVAILABLE,
        _ => STATUS_CLOUD_FILE_UNSUCCESSFUL,
    };
    let _ = overfor(i, pos, (slutt - pos).max(1), None, status);
}

#[cfg(test)]
mod tester {
    use super::*;
    use std::{
        process::Command,
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
        time::Duration,
    };

    #[test]
    fn skyfil_hentes_forst_ved_lesing() {
        for runde in 0..10 {
            test_skyfil(runde % 2 == 1);
        }
    }

    fn test_skyfil(forrige: bool) {
        const TEST_ETAG: &str = "f9d1af62d004d4da648929bc7dde552685979d6e6a78dc8f9b64eb08e9c4ccb7";
        // Explorer kan ikke registrere synkrot i skjulte AppData/Temp.
        // Test i en unik, synlig mappe under samme profil som standardmappen.
        let dir = tempfile::Builder::new()
            .prefix("SkjoldDrive-test-")
            .tempdir_in(std::env::var_os("USERPROFILE").unwrap())
            .unwrap();
        let rot = dir.path().join("Skjold Drive");
        std::fs::create_dir(&rot).unwrap();
        let server = tiny_http::Server::http("127.0.0.1:0").unwrap();
        let api = Api::ny(
            &format!("http://{}", server.server_addr().to_ip().unwrap()),
            "test",
        );
        let antall = Arc::new(AtomicUsize::new(0));
        let teller = antall.clone();
        std::thread::spawn(move || {
            while let Ok(Some(req)) = server.recv_timeout(Duration::from_secs(45)) {
                teller.fetch_add(1, Ordering::SeqCst);
                assert_eq!(req.url(), "/api/files/download?id=123");
                let svar = tiny_http::Response::from_data(b"hei".to_vec())
                    .with_status_code(206)
                    .with_header(
                        tiny_http::Header::from_bytes("Content-Range", "bytes 0-2/3").unwrap(),
                    )
                    .with_header(
                        tiny_http::Header::from_bytes(
                            "ETag",
                            "\"f9d1af62d004d4da648929bc7dde552685979d6e6a78dc8f9b64eb08e9c4ccb7\"",
                        )
                        .unwrap(),
                    );
                req.respond(svar).unwrap();
            }
        });
        if forrige {
            drop(Sky::koble_med(&rot, "test", &api, false).unwrap());
        }
        let sky = Sky::koble(&rot, "test", &api).unwrap();
        let konto = Sha256::digest(format!("Skjold Drive\0{}\0test", api.base));
        let shell_id =
            crate::utforsker::registrer(&rot, &konto).expect("Filutforsker skal tillate festing");
        let fil = rot.join("notat.txt");
        let mut e = Entry {
            id: "123".into(),
            etag: "v1".into(),
            size: 4,
            mtime: 1780000000000,
            ..Default::default()
        };
        plassholder(&fil, &e, false).unwrap();
        assert_eq!(fil.metadata().unwrap().len(), 4);
        assert!(kun_sky(&fil.metadata().unwrap()));
        e.size = 3;
        e.etag = TEST_ETAG.into();
        plassholder(&fil, &e, true).unwrap();
        assert!(kun_sky(&fil.metadata().unwrap()));
        drop(sky);
        assert!(Sky::koble(&rot, "annen", &api).is_err());
        let sky = Sky::koble(&rot, "test", &api).unwrap();
        assert_eq!(
            crate::skann::skann(&rot, &[]).unwrap()["/notat.txt"].storrelse,
            3
        );
        assert_eq!(antall.load(Ordering::SeqCst), 0);
        // En annen prosess leser filen som et program startet fra Filutforsker.
        for _ in 0..2 {
            let resultat = Command::new("cmd.exe")
                .args(["/d", "/c", "type", "notat.txt"])
                .current_dir(&rot)
                .output()
                .unwrap();
            assert!(resultat.status.success(), "{:?}", resultat);
            assert_eq!(resultat.stdout, b"hei");
        }
        assert_eq!(antall.load(Ordering::SeqCst), 1);
        // Bruk samme attributtendring som Windows-skallet, uten de klassiske verbene.
        for behold in [false, true] {
            med_fil(&fil, |h| unsafe {
                CfSetPinState(
                    h,
                    if behold {
                        CF_PIN_STATE_PINNED
                    } else {
                        CF_PIN_STATE_UNPINNED
                    },
                    CF_SET_PIN_FLAG_NONE,
                    null_mut(),
                )
            })
            .unwrap();
            let mut valg = Filvalg::default();
            valg.observer("/notat.txt", &fil.metadata().unwrap(), &Default::default());
            assert_eq!(valg.oppgaver, vec![("/notat.txt".into(), behold)]);
            utfor_valg(&fil, behold, TEST_ETAG).unwrap();
            assert_eq!(kun_sky(&fil.metadata().unwrap()), !behold);
        }
        lagring(&fil, false, false, TEST_ETAG).unwrap();
        assert!(kun_sky(&fil.metadata().unwrap()));
        lagring(&fil, true, false, TEST_ETAG).unwrap();
        assert!(festet(&fil));
        assert!(!kun_sky(&fil.metadata().unwrap()));
        assert_eq!(antall.load(Ordering::SeqCst), 3);
        let mappe = rot.join("undermappe");
        std::fs::create_dir(&mappe).unwrap();
        lagring(&mappe, true, true, "").unwrap();
        assert!(festet(&mappe));
        lagring(&mappe, false, true, "").unwrap();
        assert!(!festet(&mappe));
        std::fs::write(&fil, b"endret").unwrap();
        assert!(lagring(&fil, false, false, TEST_ETAG).is_err());
        assert_eq!(std::fs::read(&fil).unwrap(), b"endret");
        let lokalt = rot.join("lokal.txt");
        std::fs::write(&lokalt, b"hei").unwrap();
        lastet_opp(&lokalt, &e).unwrap();
        assert_eq!(std::fs::read(lokalt).unwrap(), b"hei");
        drop(sky);
        crate::utforsker::fjern_testrot(&shell_id);
    }
}

pub fn plassholder_finnes(m: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

pub fn festet(p: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    p.metadata()
        .is_ok_and(|m| m.file_attributes() & FILE_ATTRIBUTE_PINNED != 0)
}

pub fn lagring(p: &Path, behold: bool, mappe: bool, etag: &str) -> io::Result<()> {
    let m = p.metadata()?;
    if mappe {
        klargjor_mappe(p)?;
    }
    lagring_låst(p, behold, mappe, etag, &m)
}

pub fn klargjor_mappe(p: &Path) -> io::Result<()> {
    let m = p.symlink_metadata()?;
    if m.is_dir() && !plassholder_finnes(&m) {
        med_fil(p, |h| unsafe {
            CfConvertToPlaceholder(
                h,
                null(),
                0,
                CF_CONVERT_FLAG_MARK_IN_SYNC,
                null_mut(),
                null_mut(),
            )
        })?;
    }
    Ok(())
}

fn lagring_låst(
    p: &Path,
    behold: bool,
    mappe: bool,
    etag: &str,
    m: &std::fs::Metadata,
) -> io::Result<()> {
    med_fil(p, |h| unsafe {
        // Kontroller Windows sin synkstatus og identiteten under samme eksklusive lås som frigjøringen.
        if !mappe {
            let mut buf = [0u64; 600];
            let mut brukt = 0;
            let hr = CfGetPlaceholderInfo(
                h,
                CF_PLACEHOLDER_INFO_STANDARD,
                buf.as_mut_ptr().cast(),
                size_of_val(&buf) as u32,
                &mut brukt,
            );
            if hr < 0 {
                return hr;
            }
            let info = &*buf.as_ptr().cast::<CF_PLACEHOLDER_STANDARD_INFO>();
            let start = offset_of!(CF_PLACEHOLDER_STANDARD_INFO, FileIdentity);
            let slutt = start + info.FileIdentityLength as usize;
            if info.InSyncState != CF_IN_SYNC_STATE_IN_SYNC
                || slutt > size_of_val(&buf)
                || slutt > brukt as usize
            {
                return (0x80070000 | ERROR_CLOUD_FILE_NOT_IN_SYNC) as i32;
            }
            let data =
                std::slice::from_raw_parts(buf.as_ptr().cast::<u8>().add(start), slutt - start);
            if !serde_json::from_slice::<(String, String)>(data).is_ok_and(|(_, t)| t == etag) {
                return (0x80070000 | ERROR_CLOUD_FILE_NOT_IN_SYNC) as i32;
            }
        }
        let pin = if behold {
            CF_PIN_STATE_PINNED
        } else {
            CF_PIN_STATE_UNPINNED
        };
        let hr = if pinvalg(m) == Some(behold) {
            0
        } else {
            CfSetPinState(h, pin, CF_SET_PIN_FLAG_NONE, null_mut())
        };
        if hr < 0 || mappe || m.len() == 0 {
            return hr;
        }
        if behold && kun_sky(&m) {
            CfHydratePlaceholder(h, 0, -1, CF_HYDRATE_FLAG_NONE, null_mut())
        } else if !behold && !kun_sky(&m) {
            CfDehydratePlaceholder(h, 0, -1, CF_DEHYDRATE_FLAG_NONE, null_mut())
        } else {
            0
        }
    })
}

fn pinvalg(m: &std::fs::Metadata) -> Option<bool> {
    use std::os::windows::fs::MetadataExt;
    match m.file_attributes() & (FILE_ATTRIBUTE_PINNED | FILE_ATTRIBUTE_UNPINNED) {
        FILE_ATTRIBUTE_PINNED => Some(true),
        FILE_ATTRIBUTE_UNPINNED => Some(false),
        _ => None,
    }
}

#[derive(Default)]
pub struct Filvalg {
    pub oppgaver: Vec<(String, bool)>,
    pub mapper: Vec<String>,
    pub frigjort: std::collections::HashSet<String>,
}

impl Filvalg {
    pub fn observer(
        &mut self,
        sti: &str,
        m: &std::fs::Metadata,
        forrige: &std::collections::HashSet<String>,
    ) {
        if m.is_dir() {
            if !plassholder_finnes(m) {
                self.mapper.push(sti.to_owned());
            }
            return;
        }
        if m.len() == 0 || !plassholder_finnes(m) {
            return;
        }
        match pinvalg(m) {
            Some(true) if kun_sky(m) => self.oppgaver.push((sti.to_owned(), true)),
            Some(false) => {
                // Ikke kast ut filen på nytt hvis brukeren åpner den etter frigjøring.
                if !kun_sky(m) && !forrige.contains(sti) {
                    self.oppgaver.push((sti.to_owned(), false));
                }
                self.frigjort.insert(sti.to_owned());
            }
            _ => {}
        }
    }
}

pub fn utfor_valg(p: &Path, behold: bool, etag: &str) -> io::Result<()> {
    let m = p.symlink_metadata()?;
    if !m.is_file() || pinvalg(&m) != Some(behold) || kun_sky(&m) != behold {
        return Ok(());
    }
    if !behold && crate::api::sha256_fil(p)? != etag {
        return Err(io::Error::other("Filen er endret lokalt."));
    }
    lagring_låst(p, behold, false, etag, &m)
}
