import { useEffect, useState } from "react";
import type { UpdateStatus } from "@shakespeare/shared";
import { getErrorMessage, unwrapIpcResult } from "../../lib/ipc-result.js";

/** Non-blocking notice for available updates. Nothing is installed without an explicit click. */
export function UpdateNotice() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = window.shakespeare.onUpdateStatus(setStatus);
    void window.shakespeare
      .getUpdateStatus()
      .then((result) => setStatus(unwrapIpcResult(result)))
      .catch(() => setStatus(null));
    return unsubscribe;
  }, []);

  if (status === null) {
    return null;
  }

  const handleDownload = () => {
    setActionError(null);
    void window.shakespeare
      .downloadUpdate()
      .then((result) => setStatus(unwrapIpcResult(result)))
      .catch((error: unknown) => setActionError(getErrorMessage(error)));
  };

  const handleInstall = () => {
    setActionError(null);
    void window.shakespeare
      .installUpdate()
      .then((result) => unwrapIpcResult(result))
      .catch((error: unknown) => setActionError(getErrorMessage(error)));
  };

  const version = status.availableVersion ?? "";

  if (status.state === "available") {
    return (
      <section className="update-notice" aria-label="Actualización disponible">
        <p>Hay una nueva versión disponible ({version}).</p>
        <button
          className="secondary-button"
          onClick={handleDownload}
          type="button"
        >
          Descargar
        </button>
        {actionError !== null && <p role="alert">{actionError}</p>}
      </section>
    );
  }

  if (status.state === "downloading") {
    const progress = Math.round(status.downloadProgress ?? 0);
    return (
      <section className="update-notice" aria-label="Descargando actualización">
        <p>
          Descargando la versión {version} ({progress}%).
        </p>
      </section>
    );
  }

  if (status.state === "downloaded") {
    return (
      <section className="update-notice" aria-label="Actualización lista">
        <p>
          La versión {version} está lista. Se aplicará al reiniciar la
          aplicación.
        </p>
        <button
          className="secondary-button"
          onClick={handleInstall}
          type="button"
        >
          Reiniciar y actualizar
        </button>
        {actionError !== null && <p role="alert">{actionError}</p>}
      </section>
    );
  }

  if (status.state === "error" && status.error !== null) {
    return (
      <section className="update-notice" aria-label="Error de actualización">
        <p role="alert">{status.error.message}</p>
      </section>
    );
  }

  return null;
}
