"""Reprodução da abertura antes da primeira interação com a janela."""

from array import array
from io import BytesIO
import wave

from backend import config

EFEITOS_ABERTURA = ('abertura-colisao', 'abertura-giro')


def wav_com_volume(arquivo, volume):
    with wave.open(str(arquivo), 'rb') as origem:
        if origem.getsampwidth() != 2:
            raise wave.Error('O áudio de abertura deve usar PCM de 16 bits.')
        parametros = origem.getparams()
        amostras = array('h', origem.readframes(origem.getnframes()))
    ajustadas = array('h', (round(amostra * volume / 100) for amostra in amostras))
    saida = BytesIO()
    with wave.open(saida, 'wb') as destino:
        destino.setparams(parametros)
        destino.writeframes(ajustadas.tobytes())
    return saida.getvalue()


class AudioAPI:
    def tocar_som_abertura(self, efeito, volume=100):
        if efeito not in EFEITOS_ABERTURA or type(volume) is not int or not 0 <= volume <= 100:
            return False
        if volume == 0:
            return True

        try:
            import winsound

            if config.EMPACOTADO:
                pasta = config.FRONTEND_DIR / 'dist' / 'assets'
                arquivo = next(pasta.glob(f'{efeito}-*.wav'), None)
            else:
                arquivo = config.FRONTEND_DIR / 'src' / 'assets' / 'sons' / f'{efeito}.wav'

            if arquivo is None or not arquivo.is_file():
                return False
            if volume == 100:
                winsound.PlaySound(str(arquivo), winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT)
            else:
                # SND_MEMORY é síncrono na thread da bridge, sem bloquear a interface.
                winsound.PlaySound(wav_com_volume(arquivo, volume), winsound.SND_MEMORY | winsound.SND_NODEFAULT)
        except (ImportError, OSError, RuntimeError, wave.Error, EOFError):
            return False

        return True
