"""Reprodução da abertura antes da primeira interação com a janela."""

from backend import config

EFEITOS_ABERTURA = ('abertura-colisao', 'abertura-giro')


class AudioAPI:
    def tocar_som_abertura(self, efeito):
        if efeito not in EFEITOS_ABERTURA:
            return False

        try:
            import winsound

            if config.EMPACOTADO:
                pasta = config.FRONTEND_DIR / 'dist' / 'assets'
                arquivo = next(pasta.glob(f'{efeito}-*.wav'), None)
            else:
                arquivo = config.FRONTEND_DIR / 'src' / 'assets' / 'sons' / f'{efeito}.wav'

            if arquivo is None or not arquivo.is_file():
                return False
            winsound.PlaySound(
                str(arquivo),
                winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT,
            )
        except (ImportError, OSError, RuntimeError):
            return False

        return True
