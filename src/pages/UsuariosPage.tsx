import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  TextInput,
} from '../components/ui/FormControls';
import { Modal } from '../components/ui/Modal';

export const UsuariosPage: React.FC = () => {
  const { session, lists, refreshSession, t } = useAuth();
  const [users, setUsers] = useState<UsuarioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit / Approve modal
  const [editOpen, setEditOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UsuarioItem | null>(null);
  const [sociosOptions, setSociosOptions] = useState<SocioParaSelect[]>([]);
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

  const openEditUser = useCallback(
    async (user: UsuarioItem) => {
      setEditingUser(user);
      setNickname(user.nickname || '');
      setRol(user.rol || '');
      setIdSocio(user.idSocio || '');
      setFieldErrors({});
      setSaveError(null);
      setEditOpen(true);

      if (canCambiarRol || canAceptar) {
        try {
          const list = await call<SocioParaSelect[]>('getSociosParaUsuario', {});
          setSociosOptions(list);
        } catch {
          setSociosOptions([]);
        }
      }
    },
    [canCambiarRol, canAceptar]
  );

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaveError(null);

    const isOwn = editingUser.mail === session?.mail;
    const isPendiente = editingUser.estado === 'pendiente';
    const canEditRolSocio = canCambiarRol || (isPendiente && canAceptar);

    const errs: Record<string, string> = {};
    if (!nickname.trim()) errs.nickname = 'Ingresá un nickname.';
    if (isPendiente && canAceptar) {
      if (!rol) errs.rol = 'Seleccioná un rol para aprobar.';
      if (!idSocio) errs.idSocio = 'Asigná un socio para aprobar.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setSaving(true);
    try {
      await call('saveUsuario', {
        id: editingUser.id,
        nickname: nickname.trim(),
        ...(canEditRolSocio ? { rol, idSocio: idSocio || null } : {}),
      });
      setEditOpen(false);
      await fetchUsers();
      if (isOwn) {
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
        accessor: (r) => (r.rol ? resolveOptionName(lists?.roles, r.rol) : 'Sin asignar'),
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
        visible: (r) => r.estado === 'pendiente' && canAceptar,
        onClick: (r) => void openEditUser(r),
      },
      {
        label: 'Editar usuario',
        visible: (r) =>
          (r.estado !== 'pendiente' || !canAceptar) &&
          (r.mail === session?.mail || canCambiarRol),
        onClick: (r) => void openEditUser(r),
      },
      {
        label: 'Eliminar usuario',
        danger: true,
        visible: (r) => canEliminar && r.mail !== session?.mail,
        onClick: (r) => {
          setDeleteError(null);
          setDeleteTarget(r);
        },
      },
    ],
    [canAceptar, canCambiarRol, canEliminar, session?.mail, openEditUser]
  );

  const isOwnEditing = editingUser?.mail === session?.mail;
  const isPendingEditing = editingUser?.estado === 'pendiente';
  const canEditRolSocio = canCambiarRol || (isPendingEditing && canAceptar);
  const canEditNickname = isOwnEditing || canEditRolSocio;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#18201B] tracking-tight">
          {t('usuarios.titulo')}
        </h1>
        <p className="text-sm text-[#55635A]">{t('usuarios.subtitulo')}</p>
      </div>

      <DataTable
        data={users}
        columns={columns}
        getRowKey={(r) => r.id}
        actions={actions}
        loading={loading}
        error={error}
        onRetry={() => void fetchUsers()}
        searchPlaceholder="Buscar por mail, socio o nickname..."
        emptyTitle="Sin usuarios para mostrar"
        emptyDescription="No se encontraron usuarios disponibles para tu perfil."
      />

      {/* Edit / Approve Modal */}
      <Modal
        open={editOpen}
        onClose={() => !saving && setEditOpen(false)}
        title={
          isPendingEditing && canAceptar
            ? 'Aprobar solicitud de acceso'
            : 'Editar usuario'
        }
        subtitle={editingUser?.mail}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditOpen(false)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium bg-white border border-[#CBD3CC] text-[#18201B] hover:bg-[#F3F5F3] rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="usuario-form"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 text-sm font-semibold bg-[#1B5E3F] hover:bg-[#14472F] disabled:opacity-60 text-white rounded-md cursor-pointer"
            >
              {saving
                ? 'Guardando...'
                : isPendingEditing && canAceptar
                  ? 'Aprobar y guardar'
                  : 'Guardar cambios'}
            </button>
          </>
        }
      >
        <form id="usuario-form" onSubmit={handleSaveUser} className="space-y-4">
          {saveError && <ErrorBanner message={saveError} />}

          <FormField
            label="Nickname"
            htmlFor="usr-nickname"
            required
            error={fieldErrors.nickname}
          >
            <TextInput
              id="usr-nickname"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              hasError={Boolean(fieldErrors.nickname)}
              disabled={saving || !canEditNickname}
            />
          </FormField>

          {canEditRolSocio && (
            <>
              <FormField
                label="Rol"
                htmlFor="usr-rol"
                required={isPendingEditing}
                error={fieldErrors.rol}
              >
                <SelectInput
                  id="usr-rol"
                  value={rol}
                  onChange={(e) => setRol(e.target.value)}
                  hasError={Boolean(fieldErrors.rol)}
                  disabled={saving}
                >
                  <option value="">Sin asignar</option>
                  {(lists?.roles ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                    </option>
                  ))}
                </SelectInput>
              </FormField>

              <FormField
                label="Socio vinculado"
                htmlFor="usr-socio"
                required={isPendingEditing}
                error={fieldErrors.idSocio}
              >
                <SelectInput
                  id="usr-socio"
                  value={idSocio}
                  onChange={(e) => setIdSocio(e.target.value)}
                  hasError={Boolean(fieldErrors.idSocio)}
                  disabled={saving}
                >
                  <option value="">Sin asignar</option>
                  {sociosOptions.map((s) => (
                    <option key={s.idSocio} value={s.idSocio}>
                      {s.nombres}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
            </>
          )}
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
