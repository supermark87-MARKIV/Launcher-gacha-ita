//! Installa in una cartella di gioco lo ZIP di una traduzione scelto da chi usa
//! il launcher, tenendo copia dei file sostituiti. Solo libreria standard.
//!
//! In `deposito` (una cartella per gioco) restano `originali/` e `elenco.txt`:
//! una riga per file, `N|S <TAB> impronta installata <TAB> percorso relativo`
//! (N = nuovo, S = ne sostituiva uno).

use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;

const ELENCO: &str = "elenco.txt";
const MAX_FILE: usize = 20_000;

type Esito<T> = Result<T, String>;

fn err(p: &Path, e: impl std::fmt::Display) -> String {
    format!("{}: {e}", p.display())
}

/// FNV-1a a 64 bit: dice se un file è ancora quello installato da noi.
fn impronta(p: &Path) -> Esito<String> {
    let mut f = fs::File::open(p).map_err(|e| err(p, e))?;
    let (mut h, mut n) = (0xcbf2_9ce4_8422_2325_u64, 0_u64);
    let mut buf = vec![0_u8; 1 << 16];
    loop {
        let k = f.read(&mut buf).map_err(|e| err(p, e))?;
        if k == 0 {
            return Ok(format!("{h:016x}-{n}"));
        }
        n += k as u64;
        for b in &buf[..k] {
            h = (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3);
        }
    }
}

fn estrai(zip: &Path, dove: &Path) -> Esito<()> {
    // `tar.exe` fa parte di Windows 10 e 11 e apre anche gli ZIP.
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
        let mut c = Command::new(PathBuf::from(root).join("System32").join("tar.exe"));
        c.arg("-xf").arg(zip).arg("-C").arg(dove).creation_flags(0x0800_0000);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = Command::new("unzip");
        c.arg("-q").arg(zip).arg("-d").arg(dove);
        c
    };
    let out = cmd.output().map_err(|e| format!("estrazione: {e}"))?;
    if out.status.success() {
        return Ok(());
    }
    Err(format!("ZIP non leggibile: {}", String::from_utf8_lossy(&out.stderr).trim()))
}

/// File sotto `base`, percorsi relativi. I collegamenti sono rifiutati.
fn elenca(base: &Path, qui: &Path, out: &mut Vec<PathBuf>) -> Esito<()> {
    for voce in fs::read_dir(qui).map_err(|e| err(qui, e))? {
        let p = voce.map_err(|e| err(qui, e))?.path();
        let meta = fs::symlink_metadata(&p).map_err(|e| err(&p, e))?;
        if meta.is_dir() {
            elenca(base, &p, out)?;
        } else if meta.is_file() {
            out.push(p.strip_prefix(base).map_err(|e| err(&p, e))?.to_path_buf());
        } else {
            return Err(err(&p, "tipo di file non ammesso nello ZIP"));
        }
        if out.len() > MAX_FILE {
            return Err("lo ZIP contiene troppi file".into());
        }
    }
    Ok(())
}

/// Scende nelle cartelle che fanno solo da involucro ("PatchITA/Content/…").
/// Almeno una cartella dello ZIP deve esistere già nel gioco: se no, la
/// cartella scelta è sbagliata.
fn radice(estratto: &Path, gioco: &Path) -> Esito<PathBuf> {
    let mut qui = estratto.to_path_buf();
    loop {
        let mut cartelle = Vec::new();
        for v in fs::read_dir(&qui).map_err(|e| err(&qui, e))? {
            let p = v.map_err(|e| err(&qui, e))?.path();
            if p.is_dir() {
                cartelle.push(p);
            }
        }
        if cartelle.iter().any(|c| c.file_name().is_some_and(|n| gioco.join(n).is_dir())) {
            return Ok(qui);
        }
        match cartelle.as_slice() {
            [una] => qui = una.clone(),
            _ => return Err("CARTELLA".into()),
        }
    }
}

fn sicuro(rel: &Path) -> bool {
    !rel.as_os_str().is_empty() && rel.components().all(|c| matches!(c, Component::Normal(_)))
}

fn copia(da: &Path, a: &Path) -> Esito<()> {
    if let Some(d) = a.parent() {
        fs::create_dir_all(d).map_err(|e| err(d, e))?;
    }
    fs::copy(da, a).map(|_| ()).map_err(|e| err(a, e))
}

/// Estrae lo ZIP in `deposito/nuovo` e dice quali file metterebbe nel gioco.
pub fn esamina(zip: &Path, gioco: &Path, deposito: &Path) -> Esito<Vec<String>> {
    let nuovo = deposito.join("nuovo");
    if nuovo.exists() {
        fs::remove_dir_all(&nuovo).map_err(|e| err(&nuovo, e))?;
    }
    fs::create_dir_all(&nuovo).map_err(|e| err(&nuovo, e))?;
    estrai(zip, &nuovo)?;
    let da = radice(&nuovo, gioco)?;
    let mut file = Vec::new();
    elenca(&da, &da, &mut file)?;
    // I file sciolti accanto alle cartelle sono istruzioni, non parti del gioco.
    file.retain(|f| f.components().count() > 1);
    let mut nomi = Vec::new();
    for f in &file {
        nomi.push(f.to_str().filter(|s| !s.contains(['\t', '\n'])).ok_or("nome di file non valido nello ZIP")?.to_string());
    }
    nomi.sort();
    if nomi.is_empty() {
        return Err("lo ZIP è vuoto".into());
    }
    Ok(nomi)
}

/// Prepara un file già scaricato come se venisse da uno ZIP: va nel primo dei
/// `percorsi` (relativi al gioco) che esiste.
pub fn prepara_file(scaricato: &Path, nome: &str, percorsi: &[String], gioco: &Path, deposito: &Path) -> Esito<Vec<String>> {
    let rel = percorsi
        .iter()
        .map(|p| Path::new(p).join(nome))
        .find(|p| sicuro(p) && p.components().count() > 1 && p.parent().is_some_and(|d| gioco.join(d).is_dir()))
        .ok_or("CARTELLA")?;
    let nuovo = deposito.join("nuovo");
    if nuovo.exists() {
        fs::remove_dir_all(&nuovo).map_err(|e| err(&nuovo, e))?;
    }
    copia(scaricato, &nuovo.join(&rel))?;
    Ok(vec![rel.display().to_string()])
}

/// Copia nel gioco ciò che `esamina` ha estratto. Se si ferma a metà, disfa.
pub fn applica(gioco: &Path, deposito: &Path) -> Esito<usize> {
    let nuovo = deposito.join("nuovo");
    let da = radice(&nuovo, gioco)?;
    // Prima si toglie la versione precedente: gli originali restano quelli veri.
    ripristina(gioco, deposito)?;
    let mut file = Vec::new();
    elenca(&da, &da, &mut file)?;
    file.retain(|f| f.components().count() > 1);
    let esito = (|| {
        let e = deposito.join(ELENCO);
        let mut elenco = fs::File::create(&e).map_err(|x| err(&e, x))?;
        for rel in &file {
            let dest = gioco.join(rel);
            let segno = if dest.exists() {
                copia(&dest, &deposito.join("originali").join(rel))?;
                'S'
            } else {
                'N'
            };
            let riga = format!("{segno}\t{}\t{}\n", impronta(&da.join(rel))?, rel.display());
            elenco.write_all(riga.as_bytes()).map_err(|x| err(&e, x))?;
            copia(&da.join(rel), &dest)?;
        }
        Ok(file.len())
    })();
    if esito.is_err() {
        // Una copia interrotta non ha l'impronta giusta: qui si disfa comunque.
        disfa(gioco, deposito, true)?;
    }
    let _ = fs::remove_dir_all(&nuovo);
    esito
}

/// Rimette gli originali e toglie i file aggiunti. Un file cambiato dopo
/// l'installazione (il gioco si è aggiornato) non si tocca.
pub fn ripristina(gioco: &Path, deposito: &Path) -> Esito<usize> {
    disfa(gioco, deposito, false)
}

fn disfa(gioco: &Path, deposito: &Path, forza: bool) -> Esito<usize> {
    let e = deposito.join(ELENCO);
    let Ok(testo) = fs::read_to_string(&e) else {
        return Ok(0);
    };
    let mut n = 0;
    for riga in testo.lines() {
        let mut parti = riga.splitn(3, '\t');
        let (Some(segno), Some(imp), Some(rel)) = (parti.next(), parti.next(), parti.next()) else {
            continue;
        };
        let rel = Path::new(rel);
        let dest = gioco.join(rel);
        if !sicuro(rel) || !dest.is_file() || (!forza && impronta(&dest)? != imp) {
            continue;
        }
        if segno == "S" {
            copia(&deposito.join("originali").join(rel), &dest)?;
        } else {
            fs::remove_file(&dest).map_err(|x| err(&dest, x))?;
        }
        n += 1;
    }
    let _ = fs::remove_dir_all(deposito.join("originali"));
    fs::remove_file(&e).map_err(|x| err(&e, x))?;
    Ok(n)
}

#[cfg(test)]
mod prove {
    use super::*;

    fn scrivi(p: &Path, t: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, t).unwrap();
    }
    fn legge(p: &Path) -> String {
        fs::read_to_string(p).unwrap()
    }

    #[test]
    #[cfg(not(windows))]
    fn installa_aggiorna_e_ripristina() {
        let t = std::env::temp_dir().join(format!("trad-{}", std::process::id()));
        let _ = fs::remove_dir_all(&t);
        let (gioco, dep, src) = (t.join("gioco"), t.join("dep"), t.join("src"));
        scrivi(&gioco.join("Content/Paks/base.pak"), "originale");
        scrivi(&gioco.join("Binaries/gioco.exe"), "exe");
        let fai_zip = |nome: &str, v: &str| {
            let _ = fs::remove_dir_all(&src);
            scrivi(&src.join("Patch ITA/LEGGIMI.txt"), "istruzioni");
            scrivi(&src.join("Patch ITA/Content/Paks/base.pak"), v);
            scrivi(&src.join("Patch ITA/Content/Paks/ita.pak"), v);
            let z = t.join(nome);
            assert!(Command::new("zip").arg("-qr").arg(&z).arg("Patch ITA").current_dir(&src).status().unwrap().success());
            z
        };
        let (z1, z2) = (fai_zip("1.zip", "ita1"), fai_zip("2.zip", "ita2"));
        assert_eq!(esamina(&z1, &gioco, &dep).unwrap(), ["Content/Paks/base.pak", "Content/Paks/ita.pak"]);
        assert_eq!(applica(&gioco, &dep).unwrap(), 2);
        assert_eq!(legge(&gioco.join("Content/Paks/base.pak")), "ita1");
        assert!(!gioco.join("LEGGIMI.txt").exists());
        // Aggiornare non perde l'originale.
        esamina(&z2, &gioco, &dep).unwrap();
        applica(&gioco, &dep).unwrap();
        assert_eq!(legge(&gioco.join("Content/Paks/ita.pak")), "ita2");
        assert_eq!(ripristina(&gioco, &dep).unwrap(), 2);
        assert_eq!(legge(&gioco.join("Content/Paks/base.pak")), "originale");
        assert!(!gioco.join("Content/Paks/ita.pak").exists());
        // Il gioco si è aggiornato: il suo file nuovo resta.
        esamina(&z1, &gioco, &dep).unwrap();
        applica(&gioco, &dep).unwrap();
        fs::write(gioco.join("Content/Paks/base.pak"), "gioco nuovo").unwrap();
        assert_eq!(ripristina(&gioco, &dep).unwrap(), 1);
        assert_eq!(legge(&gioco.join("Content/Paks/base.pak")), "gioco nuovo");
        // File unico: finisce nel percorso che esiste, e si toglie.
        let uno = t.join("uno.pak");
        fs::write(&uno, "nte").unwrap();
        let p = ["Client/Content/Paks".to_string(), "Content/Paks".to_string()];
        assert_eq!(prepara_file(&uno, "it.pak", &p, &gioco, &dep).unwrap(), ["Content/Paks/it.pak"]);
        assert_eq!(applica(&gioco, &dep).unwrap(), 1);
        assert_eq!(legge(&gioco.join("Content/Paks/it.pak")), "nte");
        assert_eq!(ripristina(&gioco, &dep).unwrap(), 1);
        assert!(!gioco.join("Content/Paks/it.pak").exists());
        assert!(prepara_file(&uno, "../x", &p, &gioco, &dep).is_err());
        // Cartella sbagliata: niente viene toccato.
        let altra = t.join("altra");
        fs::create_dir_all(&altra).unwrap();
        assert_eq!(esamina(&z1, &altra, &dep).unwrap_err(), "CARTELLA");
        assert!(!sicuro(Path::new("../x")) && !sicuro(Path::new("/x")));
        fs::remove_dir_all(&t).unwrap();
    }
}
