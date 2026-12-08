import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { call } from '../services/api';
import {
  ApiError,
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
  const [users, setUsers] = useState<UsuarioItem[]>([]);
  const [loading, setLoading] = useState(true);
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<UsuarioItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canCambiarRol = Boolean(session?.permisos.usuarios.cambiarRol);
  const canAceptar = Boolean(session?.permisos.usuarios.aceptar);
  const canEliminar = Boolean(session?.permisos.usuarios.eliminar);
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

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await call<UsuarioItem[]>('listUsuarios', {});
      setUsers(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudo cargar la lista de usuarios.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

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
    setEditingUser(null);
    setMail('');
    setNickname('');
    setRol('');
    setIdSocio('');
    setSociosOptions([]);
    setFieldErrors({});
    setSaveError(null);
    setModalOpen(true);
    void loadSociosOptions();
  }, [loadSociosOptions]);

  const openEditUser = useCallback(
    (user: UsuarioItem) => {
      setEditingUser(user);
      setMail(user.mail || '');
      setNickname(user.nickname || '');
      setRol(user.rol || '');
      setIdSocio(user.idSocio || '');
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
    if (!canSaveModal) return;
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
          nickname: nickname.trim(),
        });
        setSuccessMessage('Usuario agregado correctamente.');
      } else if (editingUser) {
        await call('saveUsuario', {
          id: editingUser.id,
          nickname: nickname.trim(),
          rol,
          idSocio: idSocio || null,
        });
        setSuccessMessage('Usuario actualizado correctamente.');
      }

      setModalOpen(false);
      await fetchUsers();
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
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await call('deleteUsuario', { id: deleteTarget.id });
      setDeleteTarget(null);
      setSuccessMessage('Usuario eliminado correctamente.');
      await fetchUsers();
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'No se pudo eliminar el usuario.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<UsuarioItem>[] = useMemo(
    () => [
      { key: 'mail', header: 'Mail', accessor: (r) => r.mail },
      {
        key: 'socio',
        header: 'Socio',
        accessor: (r) => r.nombres || 'Sin asignar',
      },
      { key: 'nickname', header: 'Nickname', accessor: (r) => r.nickname || '—' },
      {
        key: 'rol',
        header: 'Rol',
        accessor: (r) =>
          r.rolNombre || (r.rol ? resolveOptionName(lists?.roles, r.rol) : 'Sin asignar'),
      },
      {
        key: 'estado',
        header: 'Estado',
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
              ? 'Activo'
              : r.estado === 'pendiente'
                ? 'Pendiente'
                : 'Inactivo'}
          </span>
        ),
      },
    ],
    [lists]
  );

  const actions: RowAction<UsuarioItem>[] = useMemo(
    () => [
      {
        label: 'Aprobar acceso',
        visible: (r) =>
          r.estado === 'pendiente' &&
          canCambiarRol &&
          !isOwnRow(r) &&
          !isRowLockedByAdmin(r),
        onClick: (r) => openEditUser(r),
      },
      {
        label: 'Editar usuario',
        visible: (r) =>
          (r.estado !== 'pendiente' || !canCambiarRol) &&
          !isRowLockedByAdmin(r) &&
          (isOwnRow(r) || canCambiarRol),
        onClick: (r) => openEditUser(r),
      },
      {
        label: 'Ver usuario',
        visible: (r) => isRowLockedByAdmin(r),
        onClick: (r) => openEditUser(r),
      },
      {
        label: 'Eliminar usuario',
        danger: true,
        visible: (r) => canEliminar && !isOwnRow(r) && !isRowLockedByAdmin(r),
        onClick: (r) => {
          setDeleteError(null);
          setDeleteTarget(r);
        },
      },
    ],
    [canCambiarRol, canEliminar, isOwnRow, isRowLockedByAdmin, openEditUser]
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

        {canAceptar && (
          <button
            type="button"
            onClick={openNewUser}
            className="min-h-[42px] px-4 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] text-white rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar usuario</span>
          </button>
        )}
      </div>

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
        onRetry={() => void fetchUsers()}
        searchPlaceholder="Buscar por mail, socio o nickname..."
        emptyTitle="Sin usuarios para mostrar"
        emptyDescription="No se encontraron usuarios disponibles para tu perfil."
      />

      {/* Create / Edit / View Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={
          isCreating
            ? 'Agregar usuario'
            : !canSaveModal
              ? 'Detalle de usuario'
              : editingUser?.estado === 'pendiente' && canEditRolSocio
                ? 'Aprobar solicitud de acceso'
                : 'Editar usuario'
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
              {canSaveModal ? 'Cancelar' : 'Cerrar'}
            </button>
            {canSaveModal && (
              <button
                type="submit"
                form="usuario-form"
                disabled={saving}
                className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
              >
                {saving
                  ? 'Guardando...'
                  : isCreating
                    ? 'Agregar usuario'
                    : editingUser?.estado === 'pendiente' && canEditRolSocio
                      ? 'Aprobar y guardar'
                      : 'Guardar cambios'}
              </button>
            )}
          </>
        }
      >
        <form id="usuario-form" onSubmit={handleSaveUser} className="space-y-4">
          {saveError && <ErrorBanner message={saveError} />}

          <FormField
            label="Mail de Google"
            htmlFor="usr-mail"
            required={isCreating}
            error={fieldErrors.mail}
            helpText={!isCreating ? 'El mail no se puede modificar después de creado.' : undefined}
          >
            <TextInput
              id="usr-mail"
              type="email"
              placeholder="usuario@gmail.com"
              value={mail}
              onChange={(e) => setMail(e.target.value)}
              hasError={Boolean(fieldErrors.mail)}
              disabled={saving || !canEditMail}
            />
          </FormField>

          <FormField
            label="Socio vinculado"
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
                    ? 'Cargando socios...'
                    : sociosOptions.length === 0
                      ? 'No hay socios con posición Dirigente'
                      : 'Sin asignar'}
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
                value={editingUser?.nombres || 'Sin asignar'}
                hasError={Boolean(fieldErrors.idSocio)}
                disabled
              />
            )}
          </FormField>

          <FormField
            label="Rol"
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
              <option value="">Sin asignar</option>
              {availableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField
            label="Nickname"
            htmlFor="usr-nickname"
            error={fieldErrors.nickname}
            helpText={
              isCreating
                ? 'Opcional.'
                : !isOwnEditing
                  ? 'Solo el dueño del usuario puede modificar su nickname.'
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
        title="Eliminar usuario"
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteUser()}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {deleting ? 'Eliminando...' : 'Confirmar eliminación'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError && <ErrorBanner message={deleteError} />}
          <p className="text-sm text-[#2A352E] leading-relaxed">
            ¿Estás seguro de que querés eliminar el usuario{' '}
            <span className="font-semibold">{deleteTarget?.mail}</span>? Esta acción quitará
            su acceso al sistema.
          </p>
        </div>
      </Modal>
    </div>
  );
};
