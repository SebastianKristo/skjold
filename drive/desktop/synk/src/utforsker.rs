//! Registrer synkroten i Windows-skallet. Da kan Filutforsker selv vise
//! de lokaliserte skyfilhandlingene uten en klassisk shell-utvidelse.
use std::{os::windows::ffi::OsStrExt, path::Path};
use windows::{
    core::{Result, GUID, HSTRING, PWSTR},
    Security::Cryptography::CryptographicBuffer,
    Storage::{Provider::*, StorageFolder},
    Win32::{
        Foundation::{LocalFree, HANDLE, HLOCAL},
        Security::{
            Authorization::ConvertSidToStringSidW, GetTokenInformation, TokenUser, TOKEN_USER,
        },
        System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
    },
};

struct WinRtVakt;
impl Drop for WinRtVakt {
    fn drop(&mut self) {
        unsafe { RoUninitialize() }
    }
}

fn bruker_sid() -> Result<String> {
    let mut data = [0u64; 32];
    let mut brukt = 0;
    unsafe {
        // GetCurrentProcessToken er pseudohåndtak -4 og skal ikke lukkes.
        GetTokenInformation(
            HANDLE((-4isize) as *mut _),
            TokenUser,
            Some(data.as_mut_ptr().cast()),
            size_of_val(&data) as u32,
            &mut brukt,
        )?;
        let token = &*data.as_ptr().cast::<TOKEN_USER>();
        let mut tekst = PWSTR::null();
        ConvertSidToStringSidW(token.User.Sid, &mut tekst)?;
        let sid = String::from_utf16_lossy(tekst.as_wide());
        let _ = LocalFree(Some(HLOCAL(tekst.0.cast())));
        Ok(sid)
    }
}

pub fn registrer(rot: &Path, konto: &[u8]) -> Result<HSTRING> {
    unsafe {
        RoInitialize(RO_INIT_MULTITHREADED)?;
    }
    let _vakt = WinRtVakt;
    let sti = HSTRING::from_wide(&rot.as_os_str().encode_wide().collect::<Vec<_>>());
    let mappe = StorageFolder::GetFolderFromPathAsync(&sti)?
        .join()
        .inspect_err(|_e| {
            #[cfg(test)]
            eprintln!("Filutforsker: åpne mappe {_e:?}");
        })?;
    let id = HSTRING::from(format!(
        "SkjoldDrive!{}!{}",
        bruker_sid()?,
        crate::api::hex(konto)
    ));
    if let Ok(info) = StorageProviderSyncRootManager::GetSyncRootInformationForFolder(&mappe) {
        if info.Id()? == id && info.AllowPinning()? && info.Version()?.to_string() == "0.1.4" {
            return Ok(id);
        }
    }
    let info = StorageProviderSyncRootInfo::new()?;
    info.SetId(&id)?;
    info.SetProviderId(GUID::from_u128(0x1bc53e0d_b277_4098_a939_552c8b2f49c1))?;
    info.SetPath(&mappe)?;
    info.SetDisplayNameResource(&HSTRING::from("Skjold Drive"))?;
    let exe = std::env::current_exe().map_err(|_| windows::core::Error::from_thread())?;
    info.SetIconResource(&HSTRING::from(format!("{},0", exe.display())))?;
    info.SetVersion(&HSTRING::from("0.1.4"))?;
    info.SetContext(&CryptographicBuffer::CreateFromByteArray(konto)?)?;
    info.SetHydrationPolicy(StorageProviderHydrationPolicy::Full)?;
    info.SetPopulationPolicy(StorageProviderPopulationPolicy::AlwaysFull)?;
    info.SetInSyncPolicy(StorageProviderInSyncPolicy::FileLastWriteTime)?;
    info.SetAllowPinning(true)?;
    StorageProviderSyncRootManager::Register(&info).inspect_err(|_e| {
        #[cfg(test)]
        eprintln!("Filutforsker: registrere mappe {_e:?}");
    })?;
    let registrert = StorageProviderSyncRootManager::GetSyncRootInformationForId(&id)?;
    if !registrert.AllowPinning()? {
        return Err(windows::core::Error::from_hresult(
            windows::Win32::Foundation::E_FAIL,
        ));
    }
    Ok(id)
}

#[cfg(test)]
pub fn fjern_testrot(id: &HSTRING) {
    unsafe {
        RoInitialize(RO_INIT_MULTITHREADED).unwrap();
    }
    let _vakt = WinRtVakt;
    StorageProviderSyncRootManager::Unregister(id).unwrap();
}
