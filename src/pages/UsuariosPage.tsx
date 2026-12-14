import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCacheInvalidation } from '../hooks/useCacheInvalidation';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useQuerySavedAt } from '../hooks/useQuerySavedAt';
import { call, getCached, invalidateCachePrefixes } from '../services/api';
import {
  OFFLINE_DISABLED_TOOLTIP,
  REAUTH_DISABLED_TOOLTIP,
} from '../services/networkStatus';
import {
  ApiError,
  type SiNo,
  type SocioParaSelect,
  type UsuarioItem,
} from '../types';
import { resolveOptionName } from '../utils/format';
import { DataTable, type RowAction, type TableColumn } from '../components/ui/DataTable';
import {
  ErrorBanner,
  FormField,
  SelectInput,
  SuccessBanner,
  TextInput,
} from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';
import { OfflineDataBanner } from '../components/ui/OfflineDataBanner';

function isAdminSistemaRole(rol?: string | null, rolNombre?: string | null): boolean {
  const r = (rol ?? '').trim().toLowerCase();
  const rn = (rolNombre ?? '').trim().toLowerCase();
  return (
    r === 'administrador de sistema' ||
    r === 'admin_sistema' ||
    r === 'admin' ||
    rn === 'administrador de sistema'
  );
}

function formatSocioOptionLabel(s: SocioParaSelect): string {
  const meta = [s.posicion, s.rama].filter(Boolean).join(' · ');
  return meta ? `${s.nombres} (${meta})` : s.nombres;
}

export const UsuariosPage: React.FC = () => {
  const { session, lists, refreshSession, t } = useAuth();
  const { isOffline, isReadOnly } = useOnlineStatus();
  const disabledTooltip = isOffline
    ? OFFLINE_DISABLED_TOOLTIP
    : isReadOnly
      ? REAUTH_DISABLED_TOOLTIP
      : undefined;
  const usuariosSavedAt = useQuerySavedAt('listUsuarios', {});
  const [users, setUsers] = useState<UsuarioItem[]>(
    () => getCached<UsuarioItem[]>('listUsuarios', {}) ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCached<UsuarioItem[]>('listUsuarios', {}) === undefined
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create / Edit / View modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UsuarioItem | null>(null);
  const [sociosOptions, setSociosOptions] = useState<SocioParaSelect[]>([]);
  const [sociosLoading, setSociosLoading] = useState(false);
  const [mail, setMail] = useState('');
  const [nickname, setNickname] = useState('');
  const [rol, setRol] = useState('');
  const [idSocio, setIdSocio] = useState('');
  const [tesorero, setTesorero] = useState<SiNo>('No');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<UsuarioItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canVerTodos = Boolean(session?.permisos.usuarios.verTodos);
  const canCambiarRol = Boolean(session?.permisos.usuarios.cambiarRol);
  const canAceptar = Boolean(session?.permisos.usuarios.aceptar);
  const canEliminar = Boolean(session?.permisos.usuarios.eliminar);
  const canManageUsuarios = canVerTodos || canCambiarRol || canAceptar;
  const isCurrentAdminSistema = isAdminSistemaRole(session?.rol, session?.rolNombre);

  const isOwnRow = useCallback(
    (user: UsuarioItem | null | undefined): boolean => {
      if (!user || !session?.mail) return false;
      return user.mail.trim().toLowerCase() === session.mail.trim().toLowerCase();
    },
    [session?.mail]
  );

  const isRowLockedByAdmin = useCallback(
    (user: UsuarioItem | null | undefined): boolean => {
      if (!user) return false;
      return isAdminSistemaRole(user.rol, user.rolNombre) && !isCurrentAdminSistema;
    },
    [isCurrentAdminSistema]
  );

  const fetchUsers = useCallback(
    async (forceRefresh = false, invalidateOwn = false) => {
      if (!forceRefresh) {
        const cached = getCached<UsuarioItem[]>('listUsuarios', {});
        if (cached !== undefined) {
          setUsers(cached);
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (invalidateOwn) {
        invalidateCachePrefixes(['listUsuarios']);
      }

      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await call<UsuarioItem[]>('listUsuarios', {}, { forceRefresh });
        setUsers(res);
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : 'No se pudo cargar la lista de usuarios.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  useCacheInvalidation(['listUsuarios'], () => {
    void fetchUsers(true, false);
  });

  const loadSociosOptions = useCallback(async () => {
    setSociosLoading(true);
    try {
      const list = await call<SocioParaSelect[]>('getSociosParaUsuario', {});
      setSociosOptions(list);
    } catch (err) {
      setSociosOptions([]);
      if (err instanceof ApiError) {
        setSaveError(err.message);
      }
    } finally {
      setSociosLoading(false);
    }
  }, []);

  const openNewUser = useCallback(() => {
    if (isReadOnly) return;
    setEditingUser(null);
    setMail('');
    setNickname('');
    setRol('');
    setIdSocio('');
    setTesorero('No');
    setSociosOptions([]);
    setFieldErrors({});
    setSaveError(null);
    setModalOpen(true);
    void loadSociosOptions();
  }, [isReadOnly, loadSociosOptions]);

  const openEditUser = useCallback(
    (user: UsuarioItem) => {
      setEditingUser(user);
      setMail(user.mail || '');
      setNickname(user.nickname || '');
      setRol(user.rol || '');
      setIdSocio(user.idSocio || '');
      setTesorero(user.tesorero === 'Sí' ? 'Sí' : 'No');
      setSociosOptions([]);
      setFieldErrors({});
      setSaveError(null);
      setModalOpen(true);

      const needsSociosList =
        !isRowLockedByAdmin(user) && canCambiarRol && !isOwnRow(user);
      if (needsSociosList) {
        void loadSociosOptions();
      }
    },
    [canCambiarRol, isOwnRow, isRowLockedByAdmin, loadSociosOptions]
  );

  const isCreating = editingUser === null;
  const isOwnEditing = editingUser ? isOwnRow(editingUser) : false;
  const isLockedRow = editingUser ? isRowLockedByAdmin(editingUser) : false;
  const canEditMail = isCreating;
  const canEditNickname = isCreating || (!isLockedRow && isOwnEditing);
  const canEditRolSocio = isCreating || (!isLockedRow && canCambiarRol && !isOwnEditing);
  const canSaveModal = isCreating || canEditNickname || canEditRolSocio;

  const availableRoles = useMemo(() => {
    const allRoles = lists?.roles ?? [];
    if (isCurrentAdminSistema) return allRoles;
    return allRoles.filter((r) => {
      if (!isAdminSistemaRole(r.id, r.nombre)) return true;
      // Preserve option label when viewing a read-only Admin row
      return !isCreating && editingUser?.rol === r.id;
    });
  }, [lists?.roles, isCurrentAdminSistema, isCreating, editingUser?.rol]);

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveModal || isReadOnly) return;
    setSaveError(null);

    const errs: Record<string, string> = {};
    if (isCreating && !mail.trim()) {
      errs.mail = 'Ingresá el correo de Google del usuario.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    try {
      if (isCreating) {
        await call<{ id: string }>('saveUsuario', {
          id: null,
          mail: mail.trim(),
          idSocio: idSocio || null,
          rol,
          tesorero,
          nickname: nickname.trim(),
        });
        setSuccessMessage(t('usuarios.exito.agregado'));
      } else if (editingUser) {
        await call('saveUsuario', {
          id: editingUser.id,
          nickname: nickname.trim(),
          rol,
          idSocio: idSocio || null,
          tesorero,
        });
        setSuccessMessage(t('usuarios.exito.actualizado'));
      }

      setModalOpen(false);
      if (isOwnEditing) {
        await refreshSession();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setSaveError(err.message);
      } else {
        setSaveError('No se pudo guardar el usuario.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget || isReadOnly) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await call('deleteUsuario', { id: deleteTarget.id });
      setDeleteTarget(null);
      setSuccessMessage(t('usuarios.exito.eliminado'));
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'No se pudo eliminar el usuario.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<UsuarioItem>[] = useMemo(() => {
    const cols: TableColumn<UsuarioItem>[] = [
      { key: 'mail', header: t('usuarios.col.mail'), accessor: (r) => r.mail },
      {
        key: 'socio',
        header: t('usuarios.col.socio'),
        accessor: (r) => r.nombres || t('mensajesGenerales.select.sinAsignar'),
      },
      {
        key: 'nickname',
        header: t('usuarios.col.nickname'),
        accessor: (r) => r.nickname || '—',
      },
      {
        key: 'rol',
        header: t('usuarios.col.rol'),
        accessor: (r) =>
          r.rolNombre ||
          (r.rol
            ? resolveOptionName(lists?.roles, r.rol)
            : t('mensajesGenerales.select.sinAsignar')),
      },
    ];

    if (canManageUsuarios) {
      cols.push({
        key: 'tesorero',
        header: 'Tesorero',
        accessor: (r) => r.tesorero || 'No',
      });
    }

    cols.push({
      key: 'estado',
      header: t('usuarios.col.estado'),
      accessor: (r) => r.estado,
      render: (r) => (
        <span
          className={
            r.estado === 'activo'
              ? 'text-[#1B5E3F] font-medium'
              : r.estado === 'pendiente'
                ? 'text-[#B45309] font-medium'
                : 'text-[#66736A]'
          }
        >
          {r.estado === 'activo'
            ? t('usuarios.estado.activo')
            : r.estado === 'pendiente'
              ? t('usuarios.estado.pendiente')
              : t('usuarios.estado.inactivo')}
        </span>
      ),
    });

    return cols;
  }, [canManageUsuarios, lists, t]);

  const actions: RowAction<UsuarioItem>[] = useMemo(
    () => [
      {
        label: t('usuarios.accion.aprobar'),
        visible: (r) =>
          r.estado === 'pendiente' &&
          canCambiarRol &&
          !isOwnRow(r) &&
          !isRowLockedByAdmin(r),
        disabled: () => isReadOnly,
        disabledTitle: disabledTooltip,
        onClick: (r) => openEditUser(r),
      },
      {
        label: t('usuarios.accion.editar'),
        visible: (r) =>
          (r.estado !== 'pendiente' || !canCambiarRol) &&
          !isRowLockedByAdmin(r) &&
          (isOwnRow(r) || canCambiarRol),
        disabled: () => isReadOnly,
        disabledTitle: disabledTooltip,
        onClick: (r) => openEditUser(r),
      },
      {
        label: t('usuarios.accion.ver'),
        visible: (r) => isRowLockedByAdmin(r),
        onClick: (r) => openEditUser(r),
      },
      {
        label: t('usuarios.accion.eliminar'),
        danger: true,
        visible: (r) => canEliminar && !isOwnRow(r) && !isRowLockedByAdmin(r),
        disabled: () => isReadOnly,
        disabledTitle: disabledTooltip,
        onClick: (r) => {
          setDeleteError(null);
          setDeleteTarget(r);
        },
      },
    ],
    [canCambiarRol, canEliminar, disabledTooltip, isOwnRow, isReadOnly, isRowLockedByAdmin, openEditUser, t]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
            {t('usuarios.titulo')}
          </h1>
          <p className="text-sm text-[#55635A]">{t('usuarios.subtitulo')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isReadOnly || loading || refreshing}
            title={disabledTooltip}
            onClick={() => void fetchUsers(true, true)}
            className="min-h-[42px] px-3 py-2 text-xs font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#55635A] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Actualizando...' : 'Actualizar'}</span>
          </button>

          {canAceptar && (
            <button
              type="button"
              disabled={isReadOnly}
              title={disabledTooltip}
              onClick={openNewUser}
              className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('usuarios.boton.agregar')}</span>
            </button>
          )}
        </div>
      </div>

      <OfflineDataBanner savedAt={usuariosSavedAt} />

      {successMessage && (
        <SuccessBanner
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <DataTable
        data={users}
        columns={columns}
        getRowKey={(r, idx) => r.id || `${r.mail}-${idx}`}
        actions={actions}
        loading={loading}
        error={error}
        onRetry={() => void fetchUsers(true, true)}
        searchPlaceholder={t('usuarios.buscar')}
        emptyTitle={t('usuarios.vacio.titulo')}
        emptyDescription={t('usuarios.vacio.desc')}
      />

      {/* Create / Edit / View Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          isCreating
            ? t('usuarios.boton.agregar')
            : !canSaveModal
              ? t('usuarios.modal.tituloDetalle')
              : editingUser?.estado === 'pendiente' && canEditRolSocio
                ? t('usuarios.modal.tituloAprobar')
                : t('usuarios.accion.editar')
        }
        subtitle={!isCreating ? editingUser?.mail : undefined}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {canSaveModal
                ? t('mensajesGenerales.boton.cancelar')
                : t('mensajesGenerales.boton.cerrar')}
            </button>
            {canSaveModal && (
              <button
                type="submit"
                form="usuario-form"
                disabled={saving || isReadOnly}
                title={disabledTooltip}
                className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-md cursor-pointer"
              >
                {saving
                  ? t('mensajesGenerales.boton.guardando')
                  : isCreating
                    ? t('usuarios.boton.agregar')
                    : editingUser?.estado === 'pendiente' && canEditRolSocio
                      ? t('usuarios.modal.botonAprobar')
                      : t('mensajesGenerales.boton.guardarCambios')}
              </button>
            )}
          </>
        }
      >
        <form id="usuario-form" onSubmit={handleSaveUser} className="space-y-4">
          {saveError && <ErrorBanner message={saveError} />}

          <FormField
            label={t('usuarios.form.labelMail')}
            htmlFor="usr-mail"
            required={isCreating}
            error={fieldErrors.mail}
            helpText={!isCreating ? t('usuarios.form.ayudaMail') : undefined}
          >
            <TextInput
              id="usr-mail"
              type="email"
              placeholder={t('usuarios.form.placeholderMail')}
              value={mail}
              onChange={(e) => setMail(e.target.value)}
              hasError={Boolean(fieldErrors.mail)}
              disabled={saving || !canEditMail}
            />
          </FormField>

          <FormField
            label={t('usuarios.form.labelSocio')}
            htmlFor="usr-socio"
            error={fieldErrors.idSocio}
          >
            {canEditRolSocio ? (
              <SelectInput
                id="usr-socio"
                value={idSocio}
                onChange={(e) => setIdSocio(e.target.value)}
                hasError={Boolean(fieldErrors.idSocio)}
                disabled={saving || sociosLoading}
              >
                <option value="">
                  {sociosLoading
                    ? t('usuarios.form.cargandoSocios')
                    : sociosOptions.length === 0
                      ? t('usuarios.form.sinDirigentes')
                      : t('mensajesGenerales.select.sinAsignar')}
                </option>
                {sociosOptions.map((s) => (
                  <option key={s.idSocio} value={s.idSocio}>
                    {formatSocioOptionLabel(s)}
                  </option>
                ))}
              </SelectInput>
            ) : (
              <TextInput
                id="usr-socio"
                value={editingUser?.nombres || t('mensajesGenerales.select.sinAsignar')}
                hasError={Boolean(fieldErrors.idSocio)}
                disabled
              />
            )}
          </FormField>

          <FormField
            label={t('usuarios.form.labelRol')}
            htmlFor="usr-rol"
            error={fieldErrors.rol}
          >
            <SelectInput
              id="usr-rol"
              value={rol}
              onChange={(e) => setRol(e.target.value)}
              hasError={Boolean(fieldErrors.rol)}
              disabled={saving || !canEditRolSocio}
            >
              <option value="">{t('mensajesGenerales.select.sinAsignar')}</option>
              {availableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </SelectInput>
          </FormField>

          {canManageUsuarios && (
            <FormField
              label="Tesorero"
              htmlFor="usr-tesorero"
              error={fieldErrors.tesorero}
            >
              <SelectInput
                id="usr-tesorero"
                value={tesorero}
                onChange={(e) => setTesorero(e.target.value === 'Sí' ? 'Sí' : 'No')}
                hasError={Boolean(fieldErrors.tesorero)}
                disabled={saving || !canEditRolSocio}
              >
                <option value="No">No</option>
                <option value="Sí">Sí</option>
              </SelectInput>
            </FormField>
          )}

          <FormField
            label={t('usuarios.form.labelNickname')}
            htmlFor="usr-nickname"
            error={fieldErrors.nickname}
            helpText={
              isCreating
                ? t('usuarios.form.ayudaNicknameOpcional')
                : !isOwnEditing
                  ? t('usuarios.form.ayudaNicknamePropio')
                  : undefined
            }
          >
            <TextInput
              id="usr-nickname"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              hasError={Boolean(fieldErrors.nickname)}
              disabled={saving || !canEditNickname}
            />
          </FormField>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title={t('usuarios.eliminar.titulo')}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              {t('mensajesGenerales.boton.cancelar')}
            </button>
            <button
              type="button"
              disabled={deleting || isReadOnly}
              title={disabledTooltip}
              onClick={() => void handleDeleteUser()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-md cursor-pointer"
            >
              {deleting
                ? t('usuarios.eliminar.eliminando')
                : t('usuarios.eliminar.boton')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError && <ErrorBanner message={deleteError} />}
          <p className="text-sm text-[#2A352E] leading-relaxed">
            {t('usuarios.eliminar.confirmacion', { mail: deleteTarget?.mail ?? '' })}
          </p>
        </div>
      </Modal>
    </div>
  );
};
